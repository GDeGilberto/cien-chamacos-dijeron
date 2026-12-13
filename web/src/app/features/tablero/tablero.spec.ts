import { PARTIDA_EJEMPLO, SimuladorJuego } from '../../core/simulador/simulador';
import { VistaTablero } from '../../core/contratos';
import { escalaPara } from './escenario';
import { avisoParaLetrero, pantallaPara } from './tablero';

function vistaEn(pasos: number): VistaTablero {
  const sim = new SimuladorJuego();
  sim.crearPartida(PARTIDA_EJEMPLO, 'p1');
  sim.irAEscena(pasos);
  const v = sim.vista('Tablero').payload as VistaTablero;
  sim.cerrar();
  return v;
}

describe('Tablero', () => {
  it('elige la pantalla de Figma según la vista', () => {
    expect(pantallaPara(null, false)).toBe('preparando');
    expect(pantallaPara(null, true)).toBe('bienvenida');
    expect(pantallaPara(vistaEn(0), false)).toBe('presentacion');
    expect(pantallaPara(vistaEn(1), false)).toBe('reglas');
    expect(pantallaPara(vistaEn(2), false)).toBe('cara');
    expect(pantallaPara(vistaEn(7), false)).toBe('ronda');
    expect(pantallaPara(vistaEn(13), false)).toBe('robo');
    expect(pantallaPara(vistaEn(14), false)).toBe('fin');
  });

  it('no repite en el letrero lo que la pantalla ya muestra', () => {
    expect(avisoParaLetrero('Responde: Luis')).toBeNull();
    expect(avisoParaLetrero('¡Robo!')).toBeNull();
    expect(avisoParaLetrero('Pausa: esperando al árbitro')).toBeNull();
    expect(avisoParaLetrero('Se deshizo la última acción')).toBe('Se deshizo la última acción');
    expect(avisoParaLetrero('¡Otra vez!')).toBe('¡Otra vez!');
  });

  it('escala el escenario de 1920×1080 sin deformarlo (letterbox)', () => {
    expect(escalaPara(1920, 1080)).toBe(1);
    expect(escalaPara(1280, 1024)).toBeCloseTo(1280 / 1920);
    expect(escalaPara(3840, 1600)).toBeCloseTo(1600 / 1080);
  });
});
