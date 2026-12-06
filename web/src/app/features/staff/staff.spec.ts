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
      ['RevelarRestantes', t.revelarRestantes],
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
  it('sin modo manual no hay indicador; en la lista hay un interruptor para activarlo', async () => {
    const { el, f, sim } = await montar(0);
    expect(el.querySelector('.manual')).toBeNull();
    const activar = el.querySelector<HTMLButtonElement>('.activar-manual')!;
    expect(activar.getAttribute('role')).toBe('switch');
    activar.click();
    await vi.waitFor(() => {
      f.detectChanges();
      expect(el.querySelector('.manual')).not.toBeNull();
    });
    expect(el.querySelector('.manual')!.textContent).toContain(t.manualActivoTitulo);
    expect(el.querySelector('.activar-manual')).toBeNull();
    sim.cerrar();
  });

  it('con modo manual muestra el indicador, permite quitarlo y oculta "dar más tiempo"', async () => {
    const { el, f, sim } = await montar(7);
    await sim.enviar({ tipo: 'CambiarModoManual', commandId: 'm1', turnoId: sim.estadoActual!.turnoId, payload: { activo: true } });
    await vi.waitFor(() => {
      f.detectChanges();
      expect(el.querySelector('.manual')).not.toBeNull();
    });
    expect(el.textContent).not.toContain(t.darMasTiempo);
    el.querySelector<HTMLButtonElement>('.quitar')!.click();
    await vi.waitFor(() => {
      f.detectChanges();
      expect(el.querySelector('.manual')).toBeNull();
    });
    sim.cerrar();
  });
});
