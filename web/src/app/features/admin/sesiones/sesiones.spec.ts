import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { API_SESIONES, ApiSesiones, DetalleDeSala, ResultadoDeSesion, SalaEnLinea, SinAccesoError } from '../../../core/api-sesiones';
import { TEXTOS } from '../../../core/textos';
import { consumirTomaPendiente } from '../../../core/toma-pendiente';
import { haceCuanto, LISTA_CADA_MS, nombreDeSala, PantallaSesiones } from './sesiones';

const T = TEXTOS.sesionesActivas;

const ana: SalaEnLinea = {
  id: 's-ana',
  nombre: 'Juego de Ana',
  dueno: { nombre: 'Ana', correo: 'ana@correo.com' },
  tuya: false,
  conectados: 3,
  arbitro: true,
  presentador: true,
  pantalla: true,
  partida: { id: 'p1', fase: 'Control', ronda: { numero: 2, total: 4 }, a: { nombre: 'Los Tamaleros', puntos: 120 }, b: { nombre: 'Las Pozoleras', puntos: 85 } },
  desde: new Date().toISOString(),
};
const luis: SalaEnLinea = {
  id: 's-luis',
  nombre: 'Juego de Luis',
  dueno: { nombre: 'Luis', correo: 'luis@correo.com' },
  tuya: false,
  conectados: 1,
  arbitro: true,
  presentador: false,
  pantalla: false,
  partida: null,
  desde: new Date().toISOString(),
};
const mia: SalaEnLinea = { ...ana, id: 's-mia', nombre: 'Juego de Gilberto', dueno: { nombre: 'Gilberto', correo: 'gil@correo.com' }, tuya: true, pantalla: false, presentador: false };

const detalleDe = (s: SalaEnLinea, extra: Partial<DetalleDeSala> = {}): DetalleDeSala => ({
  id: s.id,
  nombre: s.nombre,
  dueno: s.dueno,
  tuya: s.tuya,
  creada: new Date().toISOString(),
  conexiones: [
    ...(s.arbitro ? [{ rol: 'arbitro' as const, cuenta: s.dueno?.nombre ?? null, desde: new Date(Date.now() - 12 * 60_000).toISOString() }] : []),
    ...(s.presentador ? [{ rol: 'presentador' as const, cuenta: null, desde: new Date(Date.now() - 9 * 60_000).toISOString() }] : []),
    ...(s.pantalla ? [{ rol: 'pantalla' as const, cuenta: null, desde: new Date().toISOString() }] : []),
  ],
  espectadores: 0,
  partidaActiva: s.partida?.id ?? null,
  partida: s.partida,
  ...extra,
});

function apiFalsa(salas: SalaEnLinea[] | Error = [ana, luis]) {
  const r = (v: ResultadoDeSesion = 'ok') => vi.fn<(...a: unknown[]) => Promise<ResultadoDeSesion>>(async () => v);
  const api = {
    listar: vi.fn(async () => {
      if (salas instanceof Error) throw salas;
      return salas;
    }),
    detalle: vi.fn(async (id: string) => {
      const s = (salas instanceof Error ? [] : salas).find((x) => x.id === id);
      return s ? detalleDe(s) : null;
    }),
    tomar: r(),
    cambiarCodigos: r(),
    desconectar: r(),
    terminarPartida: r(),
    cerrarSala: r(),
  };
  return api;
}

async function montar(api: ReturnType<typeof apiFalsa>) {
  TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: API_SESIONES, useValue: api as unknown as ApiSesiones }] });
  const navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const f: ComponentFixture<PantallaSesiones> = TestBed.createComponent(PantallaSesiones);
  f.detectChanges();
  const el = f.nativeElement as HTMLElement;
  const asentar = async () => {
    await f.whenStable();
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
  };
  await asentar();
  const boton = (texto: string | RegExp) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) => (b.textContent ?? '').match(texto) || (b.getAttribute('aria-label') ?? '').match(texto))!;
  const tocar = async (texto: string | RegExp) => {
    boton(texto).click();
    await asentar();
  };
  const escribir = async (selector: string, valor: string) => {
    const i = el.querySelector<HTMLInputElement>(selector)!;
    i.value = valor;
    i.dispatchEvent(new Event('input'));
    await asentar();
  };
  return { f, el, navegar, asentar, boton, tocar, escribir };
}

describe('PantallaSesiones (Figma 22 · J7, J7b, J8, J8c, J9)', () => {
  afterEach(() => {
    sessionStorage.clear();
    vi.useRealTimers();
  });

  it('cargando: mientras la primera lista no llega dice «Buscando salas…»', async () => {
    const api = apiFalsa();
    api.listar.mockImplementation(() => new Promise(() => undefined));
    const { el } = await montar(api);
    expect(el.textContent).toContain(T.cargando);
  });

  it('J7b · vacío: «Nadie está jugando ahora», «0 salas en línea» y el buscador sigue ahí', async () => {
    const { el } = await montar(apiFalsa([]));
    expect(el.textContent).toContain(T.vacioTitulo);
    expect(el.textContent).toContain(T.vacioDetalle);
    expect(el.textContent).toContain('0 salas en línea');
    expect(el.querySelector('input[type=search]')).toBeTruthy();
  });

  it('error: dice que no se pudo cargar y REINTENTAR vuelve a pedir la lista', async () => {
    const api = apiFalsa(new Error('red'));
    const { el, tocar } = await montar(api);
    expect(el.querySelector('[role=alert]')?.textContent).toContain(T.error);
    expect(api.listar).toHaveBeenCalledTimes(1);
    await tocar(T.reintentar);
    expect(api.listar).toHaveBeenCalledTimes(2);
  });

  it('J7 · lista: cuenta salas y partidas, ronda, marcador y quién está conectado', async () => {
    const { el } = await montar(apiFalsa([mia, ana, luis]));
    expect(el.textContent).toContain('3 salas · 2 en juego');
    const tarjetas = [...el.querySelectorAll<HTMLElement>('.tarjeta')];
    expect(tarjetas).toHaveLength(3);
    expect(tarjetas[0].textContent).toContain('Tu sala (Gilberto)');
    expect(tarjetas[0].classList).toContain('tuya');
    expect(tarjetas[1].textContent).toContain('Sala de Ana');
    expect(tarjetas[1].textContent).toContain('EN JUEGO · Ronda 2 de 4');
    expect(tarjetas[1].textContent).toContain('Los Tamaleros 120 · Las Pozoleras 85');
    expect(tarjetas[2].textContent).toContain(T.sinPartida);
    expect(tarjetas[1].querySelectorAll('.chip.on')).toHaveLength(3);
    expect(tarjetas[2].querySelectorAll('.chip.on')).toHaveLength(1);
  });

  it('no muestra códigos, PIN ni correos en las tarjetas', async () => {
    const { el } = await montar(apiFalsa());
    expect(el.textContent).not.toContain('correo.com');
  });

  it('el buscador filtra por sala o dueño y, sin coincidencias, lo dice', async () => {
    const { el, escribir } = await montar(apiFalsa());
    await escribir('input[type=search]', 'luis');
    expect([...el.querySelectorAll('.tarjeta')].map((t) => t.textContent)).toEqual([expect.stringContaining('Sala de Luis')]);
    await escribir('input[type=search]', 'ANA@CORREO');
    expect(el.querySelectorAll('.tarjeta')).toHaveLength(1);
    await escribir('input[type=search]', 'zzz');
    expect(el.textContent).toContain(T.sinResultadosTitulo);
    expect(el.textContent).toContain(T.sinResultados('zzz'));
  });

  it('la lista se actualiza sola cada 5 s', async () => {
    vi.useFakeTimers();
    const api = apiFalsa();
    const { f } = await montar(api);
    await vi.advanceTimersByTimeAsync(LISTA_CADA_MS + 50);
    expect(api.listar.mock.calls.length).toBeGreaterThanOrEqual(2);
    f.destroy();
  });

  it('si la cuenta ya no es admin (403) sale a la portada', async () => {
    const { navegar } = await montar(apiFalsa(new SinAccesoError()));
    expect(navegar).toHaveBeenCalledWith('/');
  });

  it('«Volver» regresa al árbitro', async () => {
    const { tocar, navegar } = await montar(apiFalsa());
    await tocar(T.volver);
    expect(navegar).toHaveBeenCalledWith('/staff');
  });

  describe('J8 · detalle', () => {
    it('muestra árbitro, presentador y pantalla grande con desde cuándo y las acciones', async () => {
      const { el, tocar } = await montar(apiFalsa());
      await tocar(T.verSala('Sala de Ana'));
      const dialogo = el.querySelector('[role=dialog]')!;
      expect(dialogo.textContent).toContain('SALA DE ANA');
      expect(dialogo.textContent).toContain('Conectado hace 12 min');
      expect(dialogo.textContent).toContain('Conectado hace 9 min');
      expect(dialogo.textContent).toContain(T.pantallaGrande);
      for (const t of [T.espectador, T.cambiarCodigos, T.zonaDePeligro, T.terminarPartida, T.cerrarSala, T.cerrar]) expect(dialogo.textContent).toContain(t);
    });

    it('un rol sin conectar dice «Sin conectar» y su X no se puede tocar; TERMINAR PARTIDA exige partida', async () => {
      const { el, tocar } = await montar(apiFalsa());
      await tocar(T.verSala('Sala de Luis'));
      const dialogo = el.querySelector('[role=dialog]')!;
      expect(dialogo.textContent).toContain(T.sinConectar);
      const equis = [...dialogo.querySelectorAll<HTMLButtonElement>('.equis')];
      expect(equis.map((b) => b.disabled)).toEqual([false, true]);
      expect([...dialogo.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.includes(T.terminarPartida))!.disabled).toBe(true);
    });

    it('VER COMO ESPECTADOR abre /admin/sesiones/:id/ver', async () => {
      const { tocar, navegar } = await montar(apiFalsa());
      await tocar(T.verSala('Sala de Ana'));
      await tocar(T.espectador);
      expect(navegar).toHaveBeenCalledWith('/admin/sesiones/s-ana/ver');
    });

    it('la X desconecta ese rol y avisa', async () => {
      const api = apiFalsa();
      const { el, tocar } = await montar(api);
      await tocar(T.verSala('Sala de Ana'));
      await tocar(T.desconectarRol('árbitro'));
      expect(api.desconectar).toHaveBeenCalledWith('s-ana', 'arbitro');
      expect(el.querySelector('app-toast')?.textContent).toContain(T.desconectado('Árbitro'));
    });

    it('si la sala se cierra mientras se mira, cierra la ventana y avisa', async () => {
      vi.useFakeTimers();
      const api = apiFalsa();
      const { el, f, asentar } = await montar(api);
      (el.querySelector('.tarjeta') as HTMLButtonElement).click();
      await vi.advanceTimersByTimeAsync(10);
      await asentar();
      expect(el.querySelector('[role=dialog]')).toBeTruthy();
      api.detalle.mockResolvedValue(null);
      await vi.advanceTimersByTimeAsync(3100);
      f.detectChanges();
      expect(el.querySelector('[role=dialog]')).toBeNull();
      expect(el.querySelector('app-toast')?.textContent).toContain(T.salaCerrada);
    });
  });

  describe('J8c · tomar el control', () => {
    it('pide confirmar con el texto del organizador y no toma nada hasta que se confirma', async () => {
      const api = apiFalsa();
      const { el, tocar } = await montar(api);
      await tocar(T.verSala('Sala de Ana'));
      await tocar(T.tomar);
      const alerta = el.querySelector('[role=alertdialog]')!;
      expect(alerta.textContent).toContain('¿TOMAR EL ÁRBITRO DE ANA?');
      expect(alerta.textContent).toContain('El organizador tomó el control');
      expect(alerta.textContent).not.toContain(T.jugandoEnTuSala);
      expect(api.tomar).not.toHaveBeenCalled();
      await tocar(T.cancelar);
      expect(el.querySelector('[role=alertdialog]')).toBeNull();
      expect(api.tomar).not.toHaveBeenCalled();
    });

    it('si el admin está jugando en su propia sala, el aviso lo dice', async () => {
      const { el, tocar } = await montar(apiFalsa([mia, ana]));
      await tocar(T.verSala('Sala de Ana'));
      await tocar(T.tomar);
      expect(el.querySelector('[role=alertdialog]')?.textContent).toContain(T.jugandoEnTuSala);
    });

    it('confirmar toma la sala, deja la toma pendiente y abre la pantalla del árbitro', async () => {
      const api = apiFalsa();
      const { tocar, navegar } = await montar(api);
      await tocar(T.verSala('Sala de Ana'));
      await tocar(T.tomar);
      await tocar(T.tomarBoton);
      expect(api.tomar).toHaveBeenCalledWith('s-ana', 'arbitro');
      expect(navegar).toHaveBeenCalledWith('/staff');
      expect(consumirTomaPendiente('Staff')).toBe(true);
    });

    it('el presentador abre /presentador', async () => {
      const api = apiFalsa();
      const { el, tocar, navegar } = await montar(api);
      await tocar(T.verSala('Sala de Ana'));
      const botones = [...el.querySelectorAll<HTMLButtonElement>('.tomar')];
      botones[1].click();
      await new Promise((r) => setTimeout(r));
      await tocar(T.tomarBoton);
      expect(api.tomar).toHaveBeenCalledWith('s-ana', 'presentador');
      expect(navegar).toHaveBeenCalledWith('/presentador');
    });

    it('si falla, deja la ventana abierta con el error', async () => {
      const api = apiFalsa();
      api.tomar.mockResolvedValue('error');
      const { el, tocar, navegar } = await montar(api);
      await tocar(T.verSala('Sala de Ana'));
      await tocar(T.tomar);
      await tocar(T.tomarBoton);
      expect(el.querySelector('[role=alertdialog] [role=alert]')?.textContent).toContain(T.tomarError);
      expect(navegar).not.toHaveBeenCalled();
    });
  });

  describe('J9 · cerrar sala y terminar partida piden la contraseña', () => {
    it('cerrar: textos propios, contador de celulares y el botón espera la contraseña', async () => {
      const api = apiFalsa();
      const { el, tocar } = await montar(api);
      await tocar(T.verSala('Sala de Ana'));
      await tocar(new RegExp(`^\\s*${T.cerrarSala}\\s*$`));
      const alerta = el.querySelector('[role=alertdialog]')!;
      expect(alerta.textContent).toContain('¿CERRAR LA SALA DE ANA?');
      expect(alerta.textContent).toContain(T.cerrarDetalle);
      expect(alerta.textContent).toContain('Hay 3 celulares conectados.');
      const cerrar = [...alerta.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === T.cerrarSala)!;
      expect(cerrar.disabled).toBe(true);
    });

    it('terminar partida tiene su propio texto: conserva la sala', async () => {
      const { el, tocar } = await montar(apiFalsa());
      await tocar(T.verSala('Sala de Ana'));
      await tocar(new RegExp(`^\\s*${T.terminarPartida}\\s*$`));
      const alerta = el.querySelector('[role=alertdialog]')!;
      expect(alerta.textContent).toContain('¿TERMINAR LA PARTIDA DE ANA?');
      expect(alerta.textContent).toContain(T.terminarDetalle);
      expect(alerta.textContent).not.toContain(T.cerrarDetalle);
    });

    it('terminar partida con contraseña buena avisa y deja la sala abierta', async () => {
      const api = apiFalsa();
      const { el, f, tocar, escribir } = await montar(api);
      await tocar(T.verSala('Sala de Ana'));
      await tocar(new RegExp(`^\\s*${T.terminarPartida}\\s*$`));
      await escribir('input[type=password]', 'Clave12345');
      [...el.querySelectorAll<HTMLButtonElement>('[role=alertdialog] button')].find((b) => b.textContent?.trim() === T.terminarPartida)!.click();
      await f.whenStable();
      f.detectChanges();
      await f.whenStable();
      f.detectChanges();
      expect(api.terminarPartida).toHaveBeenCalledWith('s-ana', 'Clave12345');
      expect(el.querySelector('[role=alertdialog]')).toBeNull();
      expect(el.querySelector('[role=dialog]')).toBeTruthy();
      expect(el.querySelector('app-toast')?.textContent).toContain(T.partidaTerminada);
    });

    it('con contraseña mala dice que no es correcta y no cierra el diálogo', async () => {
      const api = apiFalsa();
      api.cerrarSala.mockResolvedValue('contrasena');
      const { el, f, tocar, escribir } = await montar(api);
      await tocar(T.verSala('Sala de Ana'));
      await tocar(new RegExp(`^\\s*${T.cerrarSala}\\s*$`));
      await escribir('input[type=password]', 'mala');
      [...el.querySelectorAll<HTMLButtonElement>('[role=alertdialog] button')].find((b) => b.textContent?.trim() === T.cerrarSala)!.click();
      await f.whenStable();
      f.detectChanges();
      await f.whenStable();
      f.detectChanges();
      expect(el.querySelector('[role=alertdialog] [role=alert]')?.textContent).toContain(T.contrasenaMala);
      expect(el.querySelector('input[type=password]')).toBeTruthy();
    });

    it('con la contraseña buena, cerrar la sala cierra el detalle y refresca la lista', async () => {
      const api = apiFalsa();
      const { el, f, tocar, escribir } = await montar(api);
      await tocar(T.verSala('Sala de Ana'));
      await tocar(new RegExp(`^\\s*${T.cerrarSala}\\s*$`));
      await escribir('input[type=password]', 'Clave12345');
      [...el.querySelectorAll<HTMLButtonElement>('[role=alertdialog] button')].find((b) => b.textContent?.trim() === T.cerrarSala)!.click();
      await f.whenStable();
      f.detectChanges();
      await f.whenStable();
      f.detectChanges();
      expect(api.cerrarSala).toHaveBeenCalledWith('s-ana', 'Clave12345');
      expect(el.querySelector('[role=dialog]')).toBeNull();
      expect(api.listar.mock.calls.length).toBeGreaterThanOrEqual(2);
    });
  });

  it('cambiar códigos pide confirmar y luego avisa', async () => {
    const api = apiFalsa();
    const { el, tocar } = await montar(api);
    await tocar(T.verSala('Sala de Ana'));
    await tocar(T.cambiarCodigos);
    expect(el.querySelector('[role=alertdialog]')?.textContent).toContain(T.cambiarTitulo);
    expect(api.cambiarCodigos).not.toHaveBeenCalled();
    await tocar(T.cambiarBoton);
    expect(api.cambiarCodigos).toHaveBeenCalledWith('s-ana');
    expect(el.querySelector('app-toast')?.textContent).toContain(T.codigosCambiados);
  });

  it('si el servidor contesta «sin permiso» en una acción, sale a la portada', async () => {
    const api = apiFalsa();
    api.cambiarCodigos.mockResolvedValue('sinPermiso');
    const { tocar, navegar } = await montar(api);
    await tocar(T.verSala('Sala de Ana'));
    await tocar(T.cambiarCodigos);
    await tocar(T.cambiarBoton);
    expect(navegar).toHaveBeenCalledWith('/');
  });
});

describe('ayudas de Sesiones activas', () => {
  it('nombreDeSala: «Tu sala (…)», «Sala de …» o el nombre de la sala si no tiene dueño', () => {
    expect(nombreDeSala({ nombre: 'x', tuya: true, dueno: { nombre: 'Gil' } })).toBe('Tu sala (Gil)');
    expect(nombreDeSala({ nombre: 'x', tuya: false, dueno: { nombre: 'Ana' } })).toBe('Sala de Ana');
    expect(nombreDeSala({ nombre: 'Juego raro', tuya: false, dueno: null })).toBe('Juego raro');
  });

  it('haceCuanto', () => {
    const ahora = Date.parse('2027-01-01T12:00:00Z');
    expect(haceCuanto('2027-01-01T11:59:40Z', ahora)).toBe(T.haceUnMomento);
    expect(haceCuanto('2027-01-01T11:48:00Z', ahora)).toBe('hace 12 min');
    expect(haceCuanto('2027-01-01T09:00:00Z', ahora)).toBe('hace 3 h');
  });
});
