import { TestBed } from '@angular/core/testing';
import { EmocionTablero } from './emocion-tablero';
import { VistaTablero } from './contratos';
import { PARTIDA_EJEMPLO, SimuladorJuego } from './simulador/simulador';
import { ServicioSonido } from './sonido/servicio-sonido';

function vistaEn(pasos: number): VistaTablero {
  const sim = new SimuladorJuego();
  sim.crearPartida(PARTIDA_EJEMPLO, 'p1');
  sim.irAEscena(pasos);
  const v = structuredClone(sim.vista('Tablero').payload as VistaTablero);
  sim.cerrar();
  return v;
}

describe('EmocionTablero: vista completa tras reconectar', () => {
  it('no compara la vista de Unirse con la anterior (no hay pulso de lo ocurrido en la caída)', () => {
    const antes = vistaEn(13);
    const despues = vistaEn(14);

    const normal = TestBed.inject(EmocionTablero);
    const emocion = vi.spyOn(TestBed.inject(ServicioSonido), 'emocion').mockReturnValue(undefined);
    normal.alVer(antes);
    emocion.mockClear();
    normal.alVer(despues);
    normal.destruir();

    TestBed.resetTestingModule();
    const completa = TestBed.inject(EmocionTablero);
    const emocion2 = vi.spyOn(TestBed.inject(ServicioSonido), 'emocion').mockReturnValue(undefined);
    completa.alVer(antes);
    emocion2.mockClear();
    completa.alVer(despues, true);
    // Con la vista anterior, el cobro de la caída dispara celebra/triste; con la vista completa, solo el estado de fondo.
    expect(emocion.mock.calls.map((c) => c[0])).toEqual(['celebra', 'triste']);
    expect(emocion2.mock.calls.map((c) => c[0])).toEqual(['espera', 'espera']);
    completa.destruir();
  });
});
