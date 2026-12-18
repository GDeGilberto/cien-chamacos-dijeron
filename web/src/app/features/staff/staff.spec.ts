import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { API_JUEGO } from '../../core/api-juego';
import { ApiSimulada } from '../../core/simulador/api-simulada';
import { ConexionJuego } from '../../core/conexion-juego';
import { TipoComando } from '../../core/contratos';
import { FUENTE_DE_VISTAS } from '../../core/fuente-de-vistas';
import { FuenteSimulada, PARTIDA_EJEMPLO, SimuladorJuego } from '../../core/simulador/simulador';
import { TEXTOS } from '../../core/textos';
import { PantallaStaff } from './staff';

const t = TEXTOS.staff;

async function montar(pasos: number) {
  const sim = new SimuladorJuego();
  sim.crearPartida(PARTIDA_EJEMPLO, 'p1');
  sim.irAEscena(pasos);
  TestBed.configureTestingModule({
    imports: [PantallaStaff],
    providers: [provideRouter([]), { provide: API_JUEGO, useValue: new ApiSimulada(sim) }],
  });
  TestBed.overrideComponent(PantallaStaff, {
    add: { providers: [{ provide: FUENTE_DE_VISTAS, useValue: new FuenteSimulada(sim) }] },
  });
  const f = TestBed.createComponent(PantallaStaff);
  f.detectChanges();
  const conexion = f.debugElement.injector.get(ConexionJuego);
  await vi.waitFor(() => expect(conexion.vista()).not.toBeNull());
  f.detectChanges();
  await f.whenStable();
  return { f, sim, conexion, el: f.nativeElement as HTMLElement };
}

const textos = (el: HTMLElement) => [...el.querySelectorAll('app-boton-staff')].map((b) => b.textContent?.trim() ?? '');

describe('PantallaStaff', () => {
  it('en Preparando solo ofrece EMPEZAR', async () => {
    const { el, sim } = await montar(0);
    const botones = textos(el);
    expect(botones.some((b) => b.includes(t.empezarPartida))).toBe(true);
    expect(botones.some((b) => b.includes(t.marcarX))).toBe(false);
    expect(botones.some((b) => b.includes(t.deshacer))).toBe(false);
    sim.cerrar();
  });

  it('solo muestra los botones de comandosPermitidos', async () => {
    const { el, conexion, sim } = await montar(7); // ronda en juego, ya reveló TAMALES
    const permitidos = conexion.vista<'Staff'>()!.comandosPermitidos;
    const botones = textos(el);
    const mapa: [TipoComando, string][] = [
      ['MarcarX', t.marcarX],
      ['YaRepeti', t.yaRepeti],
      ['Deshacer', t.deshacer],
      ['EmpezarPartida', t.empezarPartida],
      ['SiguienteRonda', t.siguiente],
    ];
    for (const [tipo, texto] of mapa) {
      expect(botones.some((b) => b.includes(texto)), tipo).toBe(permitidos.includes(tipo));
    }
    sim.cerrar();
  });

  it('el botón queda en "Esperando" hasta que el servidor responde', async () => {
    const { f, el, sim } = await montar(5); // control para A: falta YA REPITIÓ
    const boton = [...el.querySelectorAll('app-boton-staff')].find((b) => b.textContent?.includes(t.yaRepeti))!;
    boton.querySelector('button')!.dispatchEvent(new MouseEvent('click', { detail: 0 }));
    f.detectChanges();
    expect(boton.textContent).toContain(t.esperando);
    sim.cerrar();
  });
});

describe('PantallaStaff en modo manual (R-GEN-04)', () => {
  const activarManual = (sim: SimuladorJuego) =>
    sim.enviar({ tipo: 'CambiarModoManual', commandId: 'm1', turnoId: sim.estadoActual!.turnoId, payload: { activo: true } });

  afterEach(() => vi.useRealTimers());

  it('R_GEN_04: en modo manual no existe "YA REPITIÓ" y se puede marcar de inmediato', async () => {
    const { el, f, sim } = await montar(5); // control para A, esperando "Ya repitió" (sin modo manual)
    expect(textos(el).some((b) => b.includes(t.yaRepeti))).toBe(true);
    await sim.enviar({ tipo: 'CambiarModoManual', commandId: 'm2', turnoId: sim.estadoActual!.turnoId, payload: { activo: true } });
    await vi.waitFor(() => {
      f.detectChanges();
      expect(el.querySelector('.etiqueta-manual')).not.toBeNull();
    });
    expect(textos(el).some((b) => b.includes(t.yaRepeti))).toBe(false);
    expect(textos(el).some((b) => b.includes(t.marcarX))).toBe(true);
    sim.cerrar();
  });

  it('sin modo manual no hay etiqueta; en la lista hay un interruptor que la enciende', async () => {
    const { el, f, sim } = await montar(0);
    expect(el.querySelector('.etiqueta-manual')).toBeNull();
    const activar = el.querySelector<HTMLButtonElement>('.activar-manual')!;
    expect(activar.getAttribute('role')).toBe('switch');
    activar.click();
    await vi.waitFor(() => {
      f.detectChanges();
      expect(el.querySelector('.etiqueta-manual')).not.toBeNull();
    });
    expect(el.querySelector('.etiqueta-manual')!.textContent).toContain(t.manualEtiqueta);
    expect(el.querySelector('.activar-manual')).toBeNull();
    expect(el.querySelector('.manual')).toBeNull(); // ya no hay bloque grande con QUITAR
    sim.cerrar();
  });

  it('al encenderlo muestra la etiqueta, un aviso temporal y oculta "dar más tiempo"', async () => {
    const { el, f, sim } = await montar(7);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    void activarManual(sim);
    await vi.advanceTimersByTimeAsync(50);
    f.detectChanges();
    expect(el.querySelector('.etiqueta-manual')).not.toBeNull();
    expect(el.textContent).toContain(t.manualAviso);
    expect(el.querySelector('[role="status"]:not(.cargando)')).not.toBeNull();
    expect(el.textContent).not.toContain(t.darMasTiempo);
    await vi.advanceTimersByTimeAsync(6000);
    f.detectChanges();
    expect(el.textContent).not.toContain(t.manualAviso);
    expect(el.querySelector('.etiqueta-manual')).not.toBeNull(); // la etiqueta sigue mientras esté activo
    sim.cerrar();
  });

  it('al cargar con el modo manual ya activo no muestra el aviso, solo la etiqueta', async () => {
    const sim = new SimuladorJuego();
    sim.crearPartida(PARTIDA_EJEMPLO, 'p1');
    sim.irAEscena(7);
    await activarManual(sim);
    TestBed.configureTestingModule({
      imports: [PantallaStaff],
      providers: [provideRouter([]), { provide: API_JUEGO, useValue: new ApiSimulada(sim) }],
    });
    TestBed.overrideComponent(PantallaStaff, { add: { providers: [{ provide: FUENTE_DE_VISTAS, useValue: new FuenteSimulada(sim) }] } });
    const f = TestBed.createComponent(PantallaStaff);
    f.detectChanges();
    const conexion = f.debugElement.injector.get(ConexionJuego);
    await vi.waitFor(() => expect(conexion.vista()).not.toBeNull());
    f.detectChanges();
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('.etiqueta-manual')).not.toBeNull();
    expect(el.textContent).not.toContain(t.manualAviso);
    sim.cerrar();
  });
});
describe('PantallaStaff y la pantalla grande (R-SAL-11)', () => {
  beforeEach(() => sessionStorage.clear());

  const atajos = (el: HTMLElement) => [...el.querySelectorAll('.atajos > *')].map((b) => b.textContent!.trim());

  it('R_SAL_11: con la pantalla conectada no se ofrece conectar y dice EN VIVO', async () => {
    const { el, sim } = await montar(0);
    expect(el.querySelector('app-estado-pantalla')!.textContent).toContain(TEXTOS.pantallaStaff.enVivo);
    expect(atajos(el)).toEqual([TEXTOS.invitar.boton]);
    sim.cerrar();
  });

  it('R_SAL_11: con un código de sala y la pantalla conectada no queda ningún botón arriba', async () => {
    sessionStorage.setItem('cc_sesion_sala', '1');
    const { el, sim } = await montar(0);
    expect(el.querySelector('.atajos')).toBeNull();
    sim.cerrar();
  });

  it('R_SAL_11: en la ronda queda solo el icono', async () => {
    const { el, sim } = await montar(7);
    const estado = el.querySelector('app-estado-pantalla')!;
    expect(estado.textContent!.trim()).toBe('');
    expect(estado.querySelector('[role=img]')!.getAttribute('aria-label')).toBe(TEXTOS.pantallaStaff.viva);
    expect(el.querySelector('.atajos')).toBeNull();
    sim.cerrar();
  });
});

describe('PantallaStaff al regresar de conectar la pantalla (R-SAL-10)', () => {
  afterEach(() => history.replaceState(null, ''));

  it('R_SAL_10: avisa una sola vez que la pantalla quedó conectada', async () => {
    history.replaceState({ pantallaConectada: true }, '');
    const { el, sim } = await montar(0);
    expect(el.querySelector('app-aviso')!.textContent).toContain(TEXTOS.conectar.listo);
    expect(history.state.pantallaConectada).toBe(false);
    sim.cerrar();
  });
});
