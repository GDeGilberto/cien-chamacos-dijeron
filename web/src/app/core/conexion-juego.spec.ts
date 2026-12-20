import { TestBed } from '@angular/core/testing';
import { ConexionJuego } from './conexion-juego';
import { ResultadoComando, SobreComando, SobreVista, VistaStaff } from './contratos';
import { ErrorDelServidor, EstadoTransporte, FUENTE_DE_VISTAS, FuenteDeVistas, OyenteDeVistas, RespuestaDePedirEntrada, RespuestaDeTomarControl } from './fuente-de-vistas';
import { esperaEntreIntentos } from './conexion-juego';
import { RelojServidor } from './reloj-servidor';
import { marcarTomaPendiente } from './toma-pendiente';

function vistaStaff(seq: number, turnoId = seq, partidaId = 'p1'): SobreVista {
  const equipo = { nombre: 'X', puntos: 0, enControl: false, jugadorEnTurno: null, avatar: 'chamaco', color: 'oro' };
  const payload: VistaStaff = {
    comun: {
      partidaId, fase: 'Control', ronda: null, a: equipo, b: equipo, banco: 0, xs: 0, reloj: null,
      pausa: null, ganador: null, primeroEnCara: null, turnoId,
      ciclo: null, modoManual: false, preguntaDesempate: null, ahoraEpochMs: Date.now(), intentos: [], muerteSubita: null, musica: 'deck-the-halls-dizzy-crow',
    },
    pregunta: null, casillas: [], comandosPermitidos: ['MarcarX'], puedeDeshacer: false, ultimaAccion: null, aviso: null,
    preguntasLibres: [], beneficiario: null, restantesPorMostrar: [], audio: { volumen: 70, silenciado: false, musica: true, efectos: true, volumenMusica: 100 }, preguntaEnTablero: false, cambioPreguntaPendiente: false,
    tablero: { conectado: true, sonidoActivo: false },
  };
  return { tipo: 'Staff', epoca: 'e1', seq, payload };
}

const ACEPTADO: ResultadoComando = { aceptado: true, rechazo: null, version: 1 };

class FuenteFalsa implements FuenteDeVistas {
  oyente!: OyenteDeVistas;
  enviados: SobreComando[] = [];
  respuestas: (() => Promise<ResultadoComando>)[] = [];
  unirseDevuelve: SobreVista = vistaStaff(1);
  unirseFalla: unknown = null;
  unidos = 0;

  async conectar(o: OyenteDeVistas) {
    this.oyente = o;
    o.estado('conectado');
  }
  async unirse() {
    this.unidos++;
    if (this.unirseFalla) throw this.unirseFalla;
    return this.unirseDevuelve;
  }
  enviar(sobre: SobreComando) {
    this.enviados.push(sobre);
    const r = this.respuestas.shift();
    return r ? r() : Promise.resolve(ACEPTADO);
  }
  sonidos: boolean[] = [];
  async informarSonido(activo: boolean) {
    this.sonidos.push(activo);
  }
  pedidos: ('Staff' | 'Presentador')[] = [];
  pedirDevuelve: RespuestaDePedirEntrada = { estado: 'Esperando', vence: new Date(Date.now() + 15000).toISOString() };
  respuestasDadas: boolean[] = [];
  canceladas = 0;
  async pedirEntrada(rol: 'Staff' | 'Presentador') {
    this.pedidos.push(rol);
    return this.pedirDevuelve;
  }
  noMolestarLlamadas: boolean[] = [];
  noMolestarFalla = false;
  async noMolestar(_rol: 'Staff' | 'Presentador', activo: boolean) {
    this.noMolestarLlamadas.push(activo);
    if (this.noMolestarFalla) throw new Error('sin red');
    return { activo, hasta: activo ? new Date(Date.now() + 600_000).toISOString() : null };
  }
  async responderEntrada(permitir: boolean) {
    this.respuestasDadas.push(permitir);
  }
  async cancelarEntrada() {
    this.canceladas++;
  }
  tomas: ('Staff' | 'Presentador')[] = [];
  tomaDevuelve: () => Promise<RespuestaDeTomarControl> = () => Promise.resolve({ estado: 'Tomado' });
  tomarControl(rol: 'Staff' | 'Presentador') {
    this.tomas.push(rol);
    return this.tomaDevuelve();
  }
  async desconectar() {
    return;
  }
  estado(e: EstadoTransporte) {
    this.oyente.estado(e);
  }
}

describe('ConexionJuego', () => {
  let fuente: FuenteFalsa;
  let conexion: ConexionJuego;

  beforeEach(async () => {
    fuente = new FuenteFalsa();
    TestBed.configureTestingModule({ providers: [ConexionJuego, { provide: FUENTE_DE_VISTAS, useValue: fuente }] });
    conexion = TestBed.inject(ConexionJuego);
    await conexion.iniciar('Staff', 'p1');
  });

  it('se une y guarda la vista completa', () => {
    expect(fuente.unidos).toBe(1);
    expect(conexion.seq()).toBe(1);
    expect(conexion.bloqueado()).toBe(false);
  });

  it('descarta vistas con seq menor o igual al último', () => {
    expect(conexion.recibir(vistaStaff(5))).toBe(true);
    expect(conexion.recibir(vistaStaff(5))).toBe(false);
    expect(conexion.recibir(vistaStaff(3))).toBe(false);
    expect(conexion.seq()).toBe(5);
  });

  it('con otra época (el servidor reinició) reinicia el seq y acepta la vista', () => {
    conexion.recibir(vistaStaff(50));
    expect(conexion.recibir({ ...vistaStaff(2), epoca: 'e2' })).toBe(true);
    expect(conexion.seq()).toBe(2);
    expect(conexion.recibir({ ...vistaStaff(2), epoca: 'e2' })).toBe(false);
    expect(conexion.recibir({ ...vistaStaff(3), epoca: 'e2' })).toBe(true);
  });

  it('la vista de Unirse reemplaza a la actual si es de otra época o no es más vieja', () => {
    conexion.recibir(vistaStaff(9));
    expect(conexion.recibir(vistaStaff(9), true)).toBe(true);
    expect(conexion.recibir(vistaStaff(12), true)).toBe(true);
    expect(conexion.recibir({ ...vistaStaff(2), epoca: 'e2' }, true)).toBe(true);
    expect(conexion.seq()).toBe(2);
  });

  it('la respuesta de Unirse más vieja que una vista ya recibida no la pisa ni hace retroceder el seq', () => {
    conexion.recibir(vistaStaff(9));
    expect(conexion.recibir(vistaStaff(4), true)).toBe(false);
    expect(conexion.seq()).toBe(9);
    expect(conexion.recibir(vistaStaff(10))).toBe(true);
  });

  it('cuenta las vistas completas aceptadas, no las normales ni las descartadas', () => {
    const antes = conexion.entregasCompletas();
    conexion.recibir(vistaStaff(20));
    expect(conexion.entregasCompletas()).toBe(antes);
    conexion.recibir(vistaStaff(3), true);
    expect(conexion.entregasCompletas()).toBe(antes);
    conexion.recibir(vistaStaff(21), true);
    expect(conexion.entregasCompletas()).toBe(antes + 1);
  });

  it('ignora vistas de otro rol o de otra partida', () => {
    expect(conexion.recibir({ ...vistaStaff(9), tipo: 'Tablero' } as SobreVista)).toBe(false);
    expect(conexion.recibir(vistaStaff(9, 9, 'otra'))).toBe(false);
  });

  it('manda el turnoId de la última vista y un commandId nuevo', async () => {
    conexion.recibir(vistaStaff(2, 42));
    await conexion.enviar('MarcarX', {});
    const [sobre] = fuente.enviados;
    expect(sobre.turnoId).toBe(42);
    expect(sobre.commandId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('reintenta con el mismo commandId si la red falla', async () => {
    fuente.respuestas = [() => Promise.reject(new Error('red')), () => Promise.resolve(ACEPTADO)];
    const r = await conexion.enviar('MarcarX', {});
    expect(r?.aceptado).toBe(true);
    expect(fuente.enviados).toHaveLength(2);
    expect(fuente.enviados[0].commandId).toBe(fuente.enviados[1].commandId);
  });

  it('espera entre reintentos de 300 ms a 2 s', () => {
    expect([0, 1, 2, 3, 4, 8].map(esperaEntreIntentos)).toEqual([300, 600, 1200, 2000, 2000, 2000]);
  });

  it('no reintenta un error que decidió el servidor (HubException)', async () => {
    fuente.respuestas = [() => Promise.reject(new ErrorDelServidor('NoEncontrada: x', 'NoEncontrada', false))];
    const r = await conexion.enviar('MarcarX', {});
    expect(r).toBeNull();
    expect(fuente.enviados).toHaveLength(1);
    expect(conexion.aviso()?.titulo).toBe('EL SERVIDOR NO LO ACEPTÓ');
  });

  it('sí reintenta cuando el servidor pide repetir con el mismo commandId', async () => {
    fuente.respuestas = [
      () => Promise.reject(new ErrorDelServidor('No se pudo guardar. Intenta otra vez con el mismo commandId.', null, true)),
      () => Promise.resolve(ACEPTADO),
    ];
    expect((await conexion.enviar('MarcarX', {}))?.aceptado).toBe(true);
    expect(fuente.enviados[0].commandId).toBe(fuente.enviados[1].commandId);
  });

  it('si Unirse responde NoPermitido marca sinPermiso y deja de reintentar', async () => {
    fuente.unirseFalla = new ErrorDelServidor('NoPermitido: inicia sesión', 'NoPermitido', false);
    fuente.estado('reconectando');
    fuente.estado('conectado');
    await vi.waitFor(() => expect(conexion.sinPermiso()).toBe(true));
    const unidos = fuente.unidos;
    await new Promise((r) => setTimeout(r, 50));
    expect(fuente.unidos).toBe(unidos);
  });

  it('al destruirse cancela el reintento de Unirse', async () => {
    vi.useFakeTimers();
    try {
      fuente.unirseFalla = new Error('red');
      fuente.estado('reconectando');
      fuente.estado('conectado');
      await vi.advanceTimersByTimeAsync(0);
      const unidos = fuente.unidos;
      TestBed.resetTestingModule();
      await vi.advanceTimersByTimeAsync(10000);
      expect(fuente.unidos).toBe(unidos);
    } finally {
      vi.useRealTimers();
    }
  });

  it('usa ahoraEpochMs de la vista para el desfase de reloj', () => {
    const v = vistaStaff(3);
    v.payload.comun.ahoraEpochMs = Date.now() + 5000;
    conexion.recibir(v);
    expect(TestBed.inject(RelojServidor).desfaseMs()).toBeGreaterThan(4900);
  });

  it('no manda otro comando mientras uno espera respuesta (sin UI optimista)', async () => {
    let resolver!: (r: ResultadoComando) => void;
    fuente.respuestas = [() => new Promise((r) => (resolver = r))];
    const primero = conexion.enviar('MarcarX', {});
    expect(conexion.pendiente()?.tipo).toBe('MarcarX');
    expect(await conexion.enviar('MarcarX', {})).toBeNull();
    resolver(ACEPTADO);
    await primero;
    expect(conexion.pendiente()).toBeNull();
    expect(fuente.enviados).toHaveLength(1);
  });

  it('al rechazar muestra "Esa acción ya no aplica"', async () => {
    fuente.respuestas = [() => Promise.resolve({ aceptado: false, rechazo: { codigo: 'TurnoObsoleto', mensaje: '' }, version: 1 })];
    await conexion.enviar('MarcarX', {});
    expect(conexion.aviso()?.titulo).toBe('ESA ACCIÓN YA NO APLICA');
  });

  it('al reconectar bloquea los botones hasta recibir la vista de Unirse', async () => {
    fuente.estado('reconectando');
    expect(conexion.bloqueado()).toBe(true);
    expect(conexion.reconectando()).toBe(true);
    expect(await conexion.enviar('MarcarX', {})).toBeNull();

    fuente.unirseDevuelve = vistaStaff(7);
    fuente.estado('conectado');
    await vi.waitFor(() => expect(conexion.bloqueado()).toBe(false));
    expect(fuente.unidos).toBe(2);
    expect(conexion.seq()).toBe(7);
  });
});

describe('ConexionJuego en el tablero', () => {
  async function tablero() {
    const fuente = new FuenteFalsa();
    fuente.unirseDevuelve = { ...vistaStaff(1), tipo: 'Tablero' } as SobreVista;
    TestBed.configureTestingModule({ providers: [ConexionJuego, { provide: FUENTE_DE_VISTAS, useValue: fuente }] });
    const conexion = TestBed.inject(ConexionJuego);
    await conexion.iniciar('Tablero', 'p1');
    return { fuente, conexion };
  }

  it('D-51: informa si activó el sonido y lo repite al volver a unirse (el servidor cuenta cada conexión como sin sonido)', async () => {
    const { fuente, conexion } = await tablero();
    await conexion.informarSonido(true);
    expect(fuente.sonidos).toEqual([true]);

    fuente.estado('reconectando');
    fuente.estado('conectado');
    await vi.waitFor(() => expect(fuente.sonidos).toEqual([true, true]));
  });

  it('D-51: sin activar no repite nada al reconectar, y un fallo de red al informar no revienta', async () => {
    const { fuente, conexion } = await tablero();
    await conexion.informarSonido(false);
    fuente.estado('reconectando');
    fuente.estado('conectado');
    await vi.waitFor(() => expect(fuente.unidos).toBe(2));
    expect(fuente.sonidos).toEqual([false]);

    fuente.informarSonido = () => Promise.reject(new Error('red'));
    await expect(conexion.informarSonido(true)).resolves.toBeUndefined();
  });

  it('D-51: solo el tablero informa su sonido', async () => {
    const fuente = new FuenteFalsa();
    TestBed.configureTestingModule({ providers: [ConexionJuego, { provide: FUENTE_DE_VISTAS, useValue: fuente }] });
    const conexion = TestBed.inject(ConexionJuego);
    await conexion.iniciar('Staff', 'p1');
    await conexion.informarSonido(true);
    expect(fuente.sonidos).toEqual([]);
  });

  it('el aviso de Deshacer no nombra la respuesta', async () => {
    const fuente = new FuenteFalsa();
    fuente.unirseDevuelve = { ...vistaStaff(1), tipo: 'Tablero' } as SobreVista;
    TestBed.configureTestingModule({ providers: [ConexionJuego, { provide: FUENTE_DE_VISTAS, useValue: fuente }] });
    const conexion = TestBed.inject(ConexionJuego);
    await conexion.iniciar('Tablero', 'p1');
    fuente.oyente.aviso({ tipo: 'Deshacer', texto: 'Se deshizo: Reveló PONCHE +24' });
    expect(conexion.aviso()?.titulo).toBe('Se deshizo la última acción');
  });
});

describe('ConexionJuego · un solo titular por rol (R-SAL-13)', () => {
  let fuente: FuenteFalsa;
  let conexion: ConexionJuego;
  const OCUPADO = new ErrorDelServidor('Ocupado: ya hay otro celular como árbitro', 'Ocupado', false);
  const pasar = () => new Promise<void>((r) => setTimeout(r, 0));

  beforeEach(async () => {
    fuente = new FuenteFalsa();
    fuente.unirseFalla = OCUPADO;
    TestBed.configureTestingModule({ providers: [ConexionJuego, { provide: FUENTE_DE_VISTAS, useValue: fuente }] });
    conexion = TestBed.inject(ConexionJuego);
    await conexion.iniciar('Staff', 'p1');
  });

  it('si el rol está ocupado pide entrar y queda esperando con la hora en que vence', () => {
    expect(fuente.pedidos).toEqual(['Staff']);
    const e = conexion.entrada();
    expect(e.fase).toBe('esperando');
    expect(e.fase === 'esperando' && e.venceMs).toBe(Date.parse(fuente.pedirDevuelve.vence!));
  });

  it('si otro ya espera antes, lo dice y no pide de nuevo solo', async () => {
    const f = new FuenteFalsa();
    f.unirseFalla = OCUPADO;
    f.pedirDevuelve = { estado: 'Ocupado', vence: null };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [ConexionJuego, { provide: FUENTE_DE_VISTAS, useValue: f }] });
    const c = TestBed.inject(ConexionJuego);
    await c.iniciar('Staff', 'p1');
    expect(c.entrada().fase).toBe('ocupado');
  });

  describe('R-SAL-16 · No molestar', () => {
    it('si el titular activó «No molestar», queda en «noAtiende» con la hora en que termina y no vuelve a pedir solo', async () => {
      const f = new FuenteFalsa();
      f.unirseFalla = OCUPADO;
      const hasta = new Date(Date.now() + 600_000).toISOString();
      f.pedirDevuelve = { estado: 'NoAtiende', vence: hasta };
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: [ConexionJuego, { provide: FUENTE_DE_VISTAS, useValue: f }] });
      const c = TestBed.inject(ConexionJuego);
      await c.iniciar('Staff', 'p1');

      const e = c.entrada();
      expect(e.fase).toBe('noAtiende');
      expect(e.fase === 'noAtiende' && e.hastaMs).toBe(Date.parse(hasta));
      expect(f.pedidos).toHaveLength(1);
    });

    it('activarlo y apagarlo lo dice el servidor; si falla la red no cambia nada', async () => {
      fuente.unirseFalla = null;
      expect(await conexion.noMolestar(true)).toBe(true);
      expect(fuente.noMolestarLlamadas).toEqual([true]);
      expect(conexion.noMolestarHastaMs()).toBeGreaterThan(Date.now());

      fuente.noMolestarFalla = true;
      expect(await conexion.noMolestar(false)).toBe(false);
      expect(conexion.noMolestarHastaMs()).not.toBeNull();

      fuente.noMolestarFalla = false;
      expect(await conexion.noMolestar(false)).toBe(true);
      expect(conexion.noMolestarHastaMs()).toBeNull();
    });

    it('se apaga solo al llegar la hora y al reconectar (el servidor lo reinicia)', async () => {
      fuente.noMolestar = async (_rol, activo) => ({ activo, hasta: new Date(Date.now() + 80).toISOString() });
      await conexion.noMolestar(true);
      expect(conexion.noMolestarHastaMs()).not.toBeNull();
      await new Promise((r) => setTimeout(r, 150));
      expect(conexion.noMolestarHastaMs()).toBeNull();

      fuente.noMolestar = async (_rol, activo) => ({ activo, hasta: new Date(Date.now() + 600_000).toISOString() });
      await conexion.noMolestar(true);
      fuente.estado('reconectando');
      expect(conexion.noMolestarHastaMs()).toBeNull();
    });
  });

  it.each(['Permitida', 'Vencida'] as const)('al resolverse como %s vuelve a unirse y entra', async (resultado) => {
    fuente.unirseFalla = null;
    fuente.oyente.entradaResuelta!(resultado);
    await pasar();
    expect(fuente.unidos).toBe(2);
    expect(conexion.entrada().fase).toBe('normal');
    expect(conexion.seq()).toBe(1);
  });

  it('si dicen que no, espera un minuto para pedir otra vez; al segundo no se cierra la puerta', async () => {
    fuente.oyente.entradaResuelta!('Rechazada');
    const primero = conexion.entrada();
    expect(primero.fase).toBe('rechazado');
    expect(primero.fase === 'rechazado' && primero.hastaMs - Date.now()).toBeGreaterThan(55_000);

    conexion.pedirOtraVez();
    await pasar();
    expect(conexion.entrada().fase).toBe('esperando');
    fuente.oyente.entradaResuelta!('Rechazada');
    expect(conexion.entrada().fase).toBe('cerrado');
  });

  it('rechazado, cerrado o desplazado no se une solo al reconectar (sería insistir)', async () => {
    fuente.oyente.entradaResuelta!('Rechazada');
    const antes = fuente.unidos;
    fuente.estado('reconectando');
    fuente.estado('conectado');
    await pasar();
    expect(fuente.unidos).toBe(antes);
    expect(conexion.entrada().fase).toBe('rechazado');
  });

  it('si se cae la red mientras espera, al reconectar vuelve a pedir desde cero', async () => {
    expect(fuente.pedidos).toHaveLength(1);
    fuente.estado('reconectando');
    fuente.estado('conectado');
    await pasar();
    expect(fuente.pedidos).toHaveLength(2);
  });

  describe('R-SAL-14 · tomar el control', () => {
    const ocupadoComoDueno = async () => {
      fuente.pedirDevuelve = { estado: 'Esperando', vence: new Date(Date.now() + 15000).toISOString(), puedeTomar: true };
      conexion.pedirOtraVez();
      await pasar();
    };

    it('el servidor dice que es el dueño: puede tomar; si no lo dice, no', async () => {
      await ocupadoComoDueno();
      expect(conexion.puedeTomar()).toBe(true);

      fuente.pedirDevuelve = { estado: 'Esperando', vence: new Date(Date.now() + 15000).toISOString() };
      conexion.pedirOtraVez();
      await pasar();
      expect(conexion.puedeTomar()).toBe(false);
    });

    it('R-ADM-22: si el admin ya confirmó en Sesiones activas, toma sola; si no hay confirmación, solo ofrece', async () => {
      sessionStorage.clear();
      await ocupadoComoDueno();
      expect(fuente.tomas).toHaveLength(0);
      expect(conexion.puedeTomar()).toBe(true);

      marcarTomaPendiente('Staff');
      await ocupadoComoDueno();
      expect(fuente.tomas).toEqual(['Staff']);
      // La confirmación se gasta: otra espera no toma otra vez.
      await ocupadoComoDueno();
      expect(fuente.tomas).toEqual(['Staff']);
      sessionStorage.clear();
    });

    it('la ventana solo abre si puede tomar, y cancelar no manda nada', async () => {
      conexion.pedirTomarControl();
      expect(conexion.toma()).toBe('ninguno');

      conexion.puedeTomar.set(true);
      conexion.pedirTomarControl();
      expect(conexion.toma()).toBe('confirmando');
      conexion.cancelarTomarControl();
      expect(conexion.toma()).toBe('ninguno');
      expect(fuente.tomas).toHaveLength(0);
    });

    it('tomar: un toque manda una sola toma (el doble toque no repite) y luego se une', async () => {
      await ocupadoComoDueno();
      fuente.unirseFalla = null;
      let terminar!: (r: RespuestaDeTomarControl) => void;
      fuente.tomaDevuelve = () => new Promise((r) => (terminar = r));
      conexion.pedirTomarControl();

      const primera = conexion.tomarControl();
      void conexion.tomarControl();
      expect(conexion.toma()).toBe('tomando');
      expect(fuente.tomas).toEqual(['Staff']);

      terminar({ estado: 'Tomado' });
      await primera;
      expect(conexion.toma()).toBe('ninguno');
      expect(conexion.entrada().fase).toBe('normal');
      expect(conexion.puedeTomar()).toBe(false);
      expect(conexion.vista()).not.toBeNull();
    });

    it('si falla la red queda en error y reintentar vuelve a mandar la toma', async () => {
      await ocupadoComoDueno();
      fuente.tomaDevuelve = () => Promise.reject(new Error('Sin conexión'));
      await conexion.tomarControl();
      expect(conexion.toma()).toBe('error');
      expect(conexion.entrada().fase).toBe('esperando');

      fuente.unirseFalla = null;
      fuente.tomaDevuelve = () => Promise.resolve({ estado: 'Tomado' });
      await conexion.tomarControl();
      expect(fuente.tomas).toHaveLength(2);
      expect(conexion.entrada().fase).toBe('normal');
    });

    it('«NoEsDueno» o «NoPermitido» cierran la ventana y quitan el botón, sin error de red', async () => {
      await ocupadoComoDueno();
      fuente.tomaDevuelve = () => Promise.resolve({ estado: 'NoEsDueno' });
      await conexion.tomarControl();
      expect(conexion.toma()).toBe('ninguno');
      expect(conexion.puedeTomar()).toBe(false);

      conexion.puedeTomar.set(true);
      fuente.tomaDevuelve = () => Promise.reject(new ErrorDelServidor('NoPermitido: no es el dueño', 'NoPermitido', false));
      await conexion.tomarControl();
      expect(conexion.toma()).toBe('ninguno');
    });

    it('«Desplazado» por el organizador: pantalla I6, sin pedir de vuelta ni unirse solo al reconectar', async () => {
      fuente.oyente.desplazado!('Organizador');
      expect(conexion.entrada().fase).toBe('organizador');

      const antes = fuente.unidos;
      fuente.estado('reconectando');
      fuente.estado('conectado');
      await pasar();
      expect(fuente.unidos).toBe(antes);
    });

    it('R-SAL-15: «Desplazado» por otra pantalla grande la deja quieta (sin unirse sola al reconectar) hasta que se pida usarla', async () => {
      fuente.oyente.desplazado!('Pantalla');
      expect(conexion.pantallaReemplazada()).toBe(true);

      const antes = fuente.unidos;
      fuente.estado('reconectando');
      fuente.estado('conectado');
      await pasar();
      expect(fuente.unidos).toBe(antes);

      conexion.pedirOtraVez();
      await pasar();
      expect(conexion.pantallaReemplazada()).toBe(false);
      expect(fuente.unidos).toBeGreaterThan(antes);
    });

    it('«Desplazado» por ceder el lugar sigue siendo I4 (puede pedir de vuelta)', async () => {
      fuente.oyente.desplazado!('Cedio');
      expect(conexion.entrada().fase).toBe('desplazado');
    });

    it('al recargar, si el servidor dice «Desplazado» o «Desalojado», vuelve a I6 sin pedir entrada', async () => {
      const pedidosAntes = fuente.pedidos.length;
      fuente.unirseFalla = new ErrorDelServidor('Desplazado: el organizador tomó el control', 'Desplazado', false);
      conexion.pedirOtraVez();
      await pasar();
      expect(conexion.entrada().fase).toBe('organizador');
      expect(fuente.pedidos).toHaveLength(pedidosAntes);

      conexion.pedirOtraVez();
      fuente.unirseFalla = new ErrorDelServidor('Ocupado', 'Ocupado', false);
      fuente.pedirDevuelve = { estado: 'Desalojado', vence: null };
      await pasar();
      expect(conexion.entrada().fase).toBe('organizador');
    });

    it('al que esperaba entrar y le ganó el organizador le sale «Desplazada», sin sumar al contador de «no»', async () => {
      await ocupadoComoDueno();
      conexion.puedeTomar.set(false);
      fuente.oyente.entradaResuelta!('Desplazada');
      expect(conexion.entrada().fase).toBe('tomado');

      conexion.pedirOtraVez();
      await pasar();
      fuente.oyente.entradaResuelta!('Rechazada');
      expect(conexion.entrada().fase).toBe('rechazado');
    });
  });

  it('desplazado: se queda quieto hasta que la persona pide de vuelta', async () => {
    fuente.unirseFalla = null;
    fuente.oyente.desplazado!('Cedio');
    expect(conexion.entrada().fase).toBe('desplazado');
    const antes = fuente.unidos;
    fuente.estado('reconectando');
    fuente.estado('conectado');
    await pasar();
    expect(fuente.unidos).toBe(antes);

    conexion.pedirOtraVez();
    await pasar();
    expect(fuente.unidos).toBe(antes + 1);
    expect(conexion.entrada().fase).toBe('normal');
  });

  it('si al pedir ya estaba libre, se une; y no da vueltas sin fin', async () => {
    fuente.pedirDevuelve = { estado: 'Libre', vence: null };
    conexion.pedirOtraVez();
    await pasar();
    await pasar();
    expect(fuente.unidos).toBeLessThan(10);
  });

  it('el aviso al que ya está guarda cuándo vence y su respuesta se manda al servidor', async () => {
    const vence = new Date(Date.now() + 15000).toISOString();
    fuente.oyente.solicitud!({ rol: 'Staff', vence });
    expect(conexion.solicitud()).toEqual({ rol: 'Staff', venceMs: Date.parse(vence) });

    await conexion.responderSolicitud(false);
    expect(fuente.respuestasDadas).toEqual([false]);
    expect(conexion.solicitud()).toBeNull();
  });

  it('si el que pedía se arrepiente, el aviso desaparece', () => {
    fuente.oyente.solicitud!({ rol: 'Staff', vence: new Date().toISOString() });
    fuente.oyente.solicitudCancelada!();
    expect(conexion.solicitud()).toBeNull();
  });

  it('cancelar la espera se lo avisa al servidor', async () => {
    await conexion.cancelarEspera();
    expect(fuente.canceladas).toBe(1);
  });
});
