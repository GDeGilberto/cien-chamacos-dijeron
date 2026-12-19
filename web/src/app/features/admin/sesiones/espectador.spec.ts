import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { API_SESIONES, ApiSesiones, DetalleDeSala, ResultadoDeSesion } from '../../../core/api-sesiones';
import { SobreVista, VistaComun, VistaPresentador, VistaStaff, VistaTablero } from '../../../core/contratos';
import { ErrorDelServidor, EstadoTransporte } from '../../../core/fuente-de-vistas';
import { FUENTE_ESPECTADOR, FuenteDeEspectador, OyenteDeEspectador, RespuestaDeEspiar } from '../../../core/fuente-espectador';
import { TEXTOS } from '../../../core/textos';
import { consumirTomaPendiente } from '../../../core/toma-pendiente';
import { ESPERA_DEL_TITULAR_S, PantallaEspectador } from './espectador';

const T = TEXTOS.sesionesActivas;

function comun(extra: Partial<VistaComun> = {}): VistaComun {
  const eq = (nombre: string, puntos: number) => ({ nombre, puntos, enControl: false, jugadorEnTurno: null, avatar: 'chamaco', color: 'oro' });
  return {
    partidaId: 'p1', fase: 'Control', ronda: { numero: 2, total: 4, multiplicador: 2 }, a: eq('Los Tamaleros', 120), b: eq('Las Pozoleras', 85),
    banco: 65, xs: 0, reloj: null, pausa: null, ganador: null, primeroEnCara: null, turnoId: 1, ciclo: null, modoManual: false,
    preguntaDesempate: null, ahoraEpochMs: Date.now(), intentos: [], musica: 'deck-the-halls-dizzy-crow', ...extra,
  } as VistaComun;
}
const casillas = [
  { numero: 1, revelada: true, texto: 'Silencio', puntos: 38 },
  { numero: 2, revelada: true, texto: 'Una promesa', puntos: 27 },
  { numero: 3, revelada: false, texto: null, puntos: null },
];
const tablero = (c = comun(), seq = 1): SobreVista<'Tablero'> => ({
  tipo: 'Tablero', epoca: 'e1', seq,
  payload: { comun: c, pregunta: { categoria: 'Frases', texto: '¿Algo que se rompe cuando lo dices?' }, casillas, aviso: null, fallo: null, audio: null } as VistaTablero,
});
const staff = (c = comun(), seq = 1): SobreVista<'Staff'> => ({
  tipo: 'Staff', epoca: 'e1', seq,
  payload: {
    comun: c, pregunta: { categoria: 'Frases', texto: '¿Algo que se rompe cuando lo dices?' },
    casillas: casillas.map((x) => ({ ...x, texto: x.texto ?? 'Un huevo' })), comandosPermitidos: ['MarcarX'], puedeDeshacer: false, ultimaAccion: 'Reveló la 2',
    aviso: null, preguntasLibres: [], beneficiario: null, restantesPorMostrar: [], audio: { volumen: 70, silenciado: false, musica: true, efectos: true, volumenMusica: 100 },
    preguntaEnTablero: true, cambioPreguntaPendiente: false, tablero: { conectado: true, sonidoActivo: true },
  } as VistaStaff,
});
const presentador = (c = comun(), seq = 1): SobreVista<'Presentador'> => ({
  tipo: 'Presentador', epoca: 'e1', seq, payload: { comun: c, pregunta: null, casillas: [], guion: 'Di esto: ¡Bienvenidos!', siguiente: 'Revela la tercera' } as VistaPresentador,
});

function respuesta(c = comun()): RespuestaDeEspiar {
  return { salaId: 's-ana', partidaId: 'p1', tablero: tablero(c), staff: staff(c), presentador: presentador(c) };
}

class FuenteFalsa implements FuenteDeEspectador {
  oyente!: OyenteDeEspectador;
  espiadas = 0;
  desconectada = false;
  respuestas: (() => Promise<RespuestaDeEspiar>)[] = [];
  siguiente: () => Promise<RespuestaDeEspiar> = async () => respuesta();
  async conectar(o: OyenteDeEspectador) {
    this.oyente = o;
    o.estado('conectado');
  }
  async espiar() {
    this.espiadas++;
    return (this.respuestas.shift() ?? this.siguiente)();
  }
  async desconectar() {
    this.desconectada = true;
  }
  estado(e: EstadoTransporte) {
    this.oyente.estado(e);
  }
}

const detalle = (conexiones: DetalleDeSala['conexiones'], extra: Partial<DetalleDeSala> = {}): DetalleDeSala => ({
  id: 's-ana', nombre: 'Juego de Ana', dueno: { nombre: 'Ana', correo: 'ana@correo.com' }, tuya: false, creada: new Date().toISOString(),
  conexiones, espectadores: 1, partidaActiva: 'p1', partida: null, ...extra,
});
const CON_TODOS: DetalleDeSala['conexiones'] = [
  { rol: 'arbitro', cuenta: 'Ana', desde: new Date().toISOString() },
  { rol: 'presentador', cuenta: 'Luis', desde: new Date().toISOString() },
];

function apiFalsa(d: DetalleDeSala | null = detalle(CON_TODOS)) {
  const r = (v: ResultadoDeSesion = 'ok') => vi.fn<(...a: unknown[]) => Promise<ResultadoDeSesion>>(async () => v);
  return { listar: vi.fn(async () => []), detalle: vi.fn(async () => d), tomar: r(), cambiarCodigos: r(), desconectar: r(), terminarPartida: r(), cerrarSala: r() };
}

async function montar(fuente = new FuenteFalsa(), api = apiFalsa()) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: FUENTE_ESPECTADOR, useValue: fuente },
      { provide: API_SESIONES, useValue: api as unknown as ApiSesiones },
      { provide: ActivatedRoute, useValue: { snapshot: { paramMap: new Map([['salaId', 's-ana']]) } } },
    ],
  });
  const navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const f: ComponentFixture<PantallaEspectador> = TestBed.createComponent(PantallaEspectador);
  f.detectChanges();
  const el = f.nativeElement as HTMLElement;
  const asentar = async () => {
    for (let i = 0; i < 3; i++) {
      await f.whenStable();
      f.detectChanges();
    }
  };
  await asentar();
  const tocar = async (texto: string | RegExp) => {
    [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) => (b.textContent ?? '').match(texto))!.click();
    await asentar();
  };
  const tocarEnDialogo = async (texto: string | RegExp) => {
    [...el.querySelectorAll<HTMLButtonElement>('[role=alertdialog] button')].find((b) => (b.textContent ?? '').match(texto))!.click();
    await asentar();
  };
  return { f, el, fuente, api, navegar, asentar, tocar, tocarEnDialogo };
}

describe('PantallaEspectador (Figma 22 · J8b, J8d, J8e)', () => {
  afterEach(() => {
    sessionStorage.clear();
    vi.useRealTimers();
  });

  it('conectando: antes de que llegue algo dice «Conectando…»', async () => {
    const fuente = new FuenteFalsa();
    fuente.conectar = async () => new Promise(() => undefined);
    const { el } = await montar(fuente);
    expect(el.textContent).toContain(T.conectandoEspectador);
  });

  it('J8b · cinta fija «ESPECTADOR · SOLO MIRANDO» con candado y tres pestañas', async () => {
    const { el } = await montar();
    expect(el.querySelector('.cinta')?.textContent).toContain(T.espectadorTitulo);
    expect(el.querySelector('.cinta')?.textContent).toContain('Sala de Ana · el admin está observando');
    expect(el.querySelector('svg.candado')?.getAttribute('aria-label')).toBe(T.candado);
    expect([...el.querySelectorAll('[role=tab]')].map((x) => x.textContent?.trim())).toEqual(['TABLERO', 'ÁRBITRO', 'PRESENTADOR']);
  });

  it('pestaña TABLERO: ronda, pregunta, respuestas reveladas, ocultas con guion y marcador', async () => {
    const { el } = await montar();
    const t = el.querySelector('.tarjeta')!.textContent!;
    expect(t).toContain('RONDA 2 · X2');
    expect(t).toContain('¿Algo que se rompe cuando lo dices?');
    expect(t).toContain('1. Silencio');
    expect(t).toContain('38');
    expect(t).toContain('3.');
    expect(t).not.toContain('Un huevo');
    expect(t).toContain('Los Tamaleros');
    expect(t).toContain('120');
    expect(el.textContent).toContain(T.nota('Ana', 'Luis'));
  });

  it('ÁRBITRO y PRESENTADOR muestran lo que ve cada rol, sin ningún botón de comando', async () => {
    const { el, tocar } = await montar();
    await tocar(T.pestanas.arbitro);
    expect(el.querySelector('.tarjeta')!.textContent).toContain('Reveló la 2');
    expect(el.querySelector('.tarjeta')!.textContent).toContain('Un huevo');
    await tocar(T.pestanas.presentador);
    expect(el.querySelector('.tarjeta')!.textContent).toContain('Di esto: ¡Bienvenidos!');
    expect(el.querySelector('.tarjeta')!.textContent).toContain('Revela la tercera');
    // Solo hay pestañas y los botones de abajo: nada que mande comandos.
    const botones = [...el.querySelectorAll('button')].map((b) => b.textContent?.trim());
    expect(botones.filter((b) => b && !([T.pestanas.tablero, T.pestanas.arbitro, T.pestanas.presentador, T.tomarControl, T.volverASesiones] as string[]).includes(b))).toEqual([]);
  });

  it('una vista nueva por el hub actualiza el marcador; una vieja (seq menor) se ignora', async () => {
    const { f, el, fuente } = await montar();
    const c2 = comun({ a: { ...comun().a, puntos: 150 } });
    fuente.oyente.vista(tablero(c2, 2));
    f.detectChanges();
    expect(el.querySelector('.equipo b')?.textContent).toBe('150');
    fuente.oyente.vista(tablero(comun(), 1));
    f.detectChanges();
    expect(el.querySelector('.equipo b')?.textContent).toBe('150');
    // Otra partida de la misma conexión no se mezcla.
    fuente.oyente.vista(tablero(comun({ partidaId: 'otra', a: { ...comun().a, puntos: 999 } }), 9));
    f.detectChanges();
    expect(el.querySelector('.equipo b')?.textContent).toBe('150');
  });

  it('J8d · cuando la partida termina no se cierra: cinta verde con el ganador y marcador final', async () => {
    const { f, el, fuente } = await montar();
    fuente.oyente.vista(tablero(comun({ fase: 'Terminada', ganador: 'A' }), 2));
    f.detectChanges();
    const cinta = el.querySelector('.cinta')!;
    expect(cinta.classList).toContain('termino');
    expect(cinta.textContent).toContain('LA PARTIDA TERMINÓ');
    expect(cinta.textContent).toContain('Marcador final · ganaron Los Tamaleros');
    expect(el.querySelector('.tarjeta')?.textContent).toContain('120');
    expect(fuente.desconectada).toBe(false);
    expect(el.textContent).not.toContain(T.tomarControl);
    expect(el.textContent).toContain(T.volverASesiones);
  });

  it('terminada a la mitad: marcador final sin ganador', async () => {
    const { f, el, fuente } = await montar();
    fuente.oyente.vista(tablero(comun({ fase: 'Abandonada' }), 2));
    f.detectChanges();
    expect(el.querySelector('.cinta')?.textContent).toContain(T.terminoMarcador(null));
  });

  it('sin partida en curso dice que aparecerá cuando empiecen una', async () => {
    const fuente = new FuenteFalsa();
    fuente.siguiente = async () => ({ salaId: 's-ana', partidaId: null, tablero: null, staff: null, presentador: null });
    const { el } = await montar(fuente, apiFalsa(detalle(CON_TODOS, { partidaActiva: null })));
    expect(el.textContent).toContain(T.sinPartidaTitulo);
    expect(el.textContent).not.toContain(T.tomarControl);
  });

  it('si la sala empieza otra partida, vuelve a espiar', async () => {
    vi.useFakeTimers();
    const api = apiFalsa(detalle(CON_TODOS, { partidaActiva: 'p2' }));
    const { fuente, f } = await montar(new FuenteFalsa(), api);
    const antes = fuente.espiadas;
    await vi.advanceTimersByTimeAsync(3100);
    expect(fuente.espiadas).toBeGreaterThan(antes);
    f.destroy();
  });

  describe('J8e · el árbitro se desconecta', () => {
    const SIN_ARBITRO = detalle([{ rol: 'presentador', cuenta: 'Luis', desde: new Date().toISOString() }]);

    it('cinta roja «ANA SE DESCONECTÓ» con cuenta regresiva de 15 s y sin botón de tomar todavía', async () => {
      vi.useFakeTimers();
      const api = apiFalsa(detalle(CON_TODOS));
      const { el, f, asentar } = await montar(new FuenteFalsa(), api);
      expect(el.textContent).toContain(T.tomarControl);
      api.detalle.mockResolvedValue(SIN_ARBITRO);
      await vi.advanceTimersByTimeAsync(3100);
      await asentar();
      const cinta = el.querySelector('.cinta')!;
      expect(cinta.classList).toContain('desconectado');
      expect(cinta.textContent).toContain('ANA SE DESCONECTÓ');
      expect(cinta.textContent).toMatch(/Esperando que vuelva… \d+ s/);
      expect(el.textContent).not.toContain(T.tomarSuLugar);
      expect(el.textContent).not.toContain(T.tomarControl);
      f.destroy();
    });

    it('pasados los 15 s se ofrece «TOMAR SU LUGAR»', async () => {
      vi.useFakeTimers();
      const api = apiFalsa(detalle(CON_TODOS));
      const { el, f, asentar } = await montar(new FuenteFalsa(), api);
      api.detalle.mockResolvedValue(SIN_ARBITRO);
      await vi.advanceTimersByTimeAsync(3100);
      await vi.advanceTimersByTimeAsync((ESPERA_DEL_TITULAR_S + 1) * 1000);
      await asentar();
      expect(el.textContent).toContain(T.tomarSuLugar);
      expect(el.querySelector('.cinta')?.textContent).toContain(T.desconectoLibre);
      f.destroy();
    });

    it('si el árbitro vuelve, la cinta vuelve a ser la de «solo mirando»', async () => {
      vi.useFakeTimers();
      const api = apiFalsa(detalle(CON_TODOS));
      const { el, f, asentar } = await montar(new FuenteFalsa(), api);
      api.detalle.mockResolvedValue(SIN_ARBITRO);
      await vi.advanceTimersByTimeAsync(3100);
      api.detalle.mockResolvedValue(detalle(CON_TODOS));
      await vi.advanceTimersByTimeAsync(3100);
      await asentar();
      expect(el.querySelector('.cinta')?.classList).not.toContain('desconectado');
      expect(el.querySelector('.cinta')?.textContent).toContain(T.espectadorTitulo);
      f.destroy();
    });
  });

  describe('J8c · tomar el control desde el espectador', () => {
    it('confirma, toma el árbitro, deja la toma pendiente y abre /staff', async () => {
      const { el, api, navegar, tocar, tocarEnDialogo } = await montar();
      await tocar(T.tomarControl);
      const alerta = el.querySelector('[role=alertdialog]')!;
      expect(alerta.textContent).toContain('¿TOMAR EL ÁRBITRO DE ANA?');
      expect(api.tomar).not.toHaveBeenCalled();
      await tocarEnDialogo(T.tomarBoton);
      expect(api.tomar).toHaveBeenCalledWith('s-ana', 'arbitro');
      expect(navegar).toHaveBeenCalledWith('/staff');
      expect(consumirTomaPendiente('Staff')).toBe(true);
    });

    it('si el admin juega en su propia sala, el aviso lo dice', async () => {
      const api = apiFalsa();
      api.listar.mockResolvedValue([{ id: 's-mia', tuya: true, arbitro: true, presentador: false } as never]);
      const { el, tocar } = await montar(new FuenteFalsa(), api);
      await tocar(T.tomarControl);
      expect(el.querySelector('[role=alertdialog]')?.textContent).toContain(T.jugandoEnTuSala);
    });

    it('cancelar no toma nada', async () => {
      const { el, api, tocar, tocarEnDialogo } = await montar();
      await tocar(T.tomarControl);
      await tocarEnDialogo(T.cancelar);
      expect(el.querySelector('[role=alertdialog]')).toBeNull();
      expect(api.tomar).not.toHaveBeenCalled();
    });

    it('si falla, muestra el error y se queda', async () => {
      const api = apiFalsa();
      api.tomar.mockResolvedValue('error');
      const { el, navegar, tocar, tocarEnDialogo } = await montar(new FuenteFalsa(), api);
      await tocar(T.tomarControl);
      await tocarEnDialogo(T.tomarBoton);
      expect(el.querySelector('[role=alertdialog] [role=alert]')?.textContent).toContain(T.tomarError);
      expect(navegar).not.toHaveBeenCalled();
    });
  });

  it('VOLVER A SESIONES regresa a la lista', async () => {
    const { tocar, navegar } = await montar();
    await tocar(T.volverASesiones);
    expect(navegar).toHaveBeenCalledWith('/admin/sesiones');
  });

  it('si el servidor dice NoPermitido (ya no eres admin) sale a la portada', async () => {
    const fuente = new FuenteFalsa();
    fuente.siguiente = async () => {
      throw new ErrorDelServidor('NoPermitido: solo la administración puede mirar', 'NoPermitido', false);
    };
    const { navegar } = await montar(fuente);
    expect(navegar).toHaveBeenCalledWith('/');
  });

  it('si la sala ya no está abierta lo dice', async () => {
    const fuente = new FuenteFalsa();
    fuente.siguiente = async () => {
      throw new ErrorDelServidor('NoEncontrada: esa sala no está abierta', 'NoEncontrada', false);
    };
    const { el } = await montar(fuente, apiFalsa(null));
    expect(el.textContent).toContain(T.salaCerrada);
  });

  it('error de red al abrir: dice que no se pudo y REINTENTAR vuelve a espiar', async () => {
    const fuente = new FuenteFalsa();
    fuente.respuestas.push(async () => {
      throw new Error('red');
    });
    const { el, tocar } = await montar(fuente);
    expect(el.querySelector('[role=alert]')?.textContent).toContain(T.errorEspectador);
    await tocar(T.reintentar);
    expect(fuente.espiadas).toBe(2);
    expect(el.querySelector('.cinta')?.textContent).toContain(T.espectadorTitulo);
  });

  it('al reconectar vuelve a espiar (el servidor ya no lo tiene en los grupos)', async () => {
    const { fuente, f } = await montar();
    fuente.estado('reconectando');
    f.detectChanges();
    expect(f.nativeElement.textContent).toContain(T.reconectando);
    fuente.estado('conectado');
    await f.whenStable();
    expect(fuente.espiadas).toBe(2);
  });

  it('al salir de la pantalla cierra la conexión', async () => {
    const { f, fuente } = await montar();
    f.destroy();
    expect(fuente.desconectada).toBe(true);
  });
});
