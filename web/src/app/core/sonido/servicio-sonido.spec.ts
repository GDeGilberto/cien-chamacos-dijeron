import { TestBed } from '@angular/core/testing';
import { VistaTablero } from '../contratos';
import { PARTIDA_EJEMPLO, SimuladorJuego } from '../simulador/simulador';
import { ServicioSonido } from './servicio-sonido';

function vista(audio: VistaTablero['audio']): VistaTablero {
  const sim = new SimuladorJuego();
  sim.crearPartida(PARTIDA_EJEMPLO, 'p1');
  const v = { ...(sim.vista('Tablero').payload as VistaTablero), audio };
  sim.cerrar();
  return v;
}

describe('ServicioSonido: lo que fija el staff (D-41)', () => {
  it('aplica el audio del staff una vez por cambio y deja mover el volumen a mano entre cambios', () => {
    const s = TestBed.inject(ServicioSonido);
    s.alVer(vista({ volumen: 30, silenciado: true, musica: false, efectos: false }));
    expect(s.volumen()).toBeCloseTo(0.3);
    expect(s.silenciado()).toBe(true);
    expect(s.musica()).toBe(false);
    expect(s.efectos()).toBe(false);

    s.ajustarVolumen(0.9); // a mano en el tablero
    s.alVer(vista({ volumen: 30, silenciado: true, musica: false, efectos: false })); // misma orden del staff: no la repite
    expect(s.volumen()).toBeCloseTo(0.9);

    s.alVer(vista({ volumen: 50, silenciado: false, musica: true, efectos: true })); // otra orden: sí manda
    expect(s.volumen()).toBeCloseTo(0.5);
    expect(s.silenciado()).toBe(false);
  });

  it('sin audio del staff no toca las preferencias locales', () => {
    const s = TestBed.inject(ServicioSonido);
    const antes = s.volumen();
    s.alVer(vista(null));
    expect(s.volumen()).toBe(antes);
  });
});
