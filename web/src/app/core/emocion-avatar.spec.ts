import { VistaTablero } from './contratos';
import { emocionesDe } from './emocion-avatar';
import { PARTIDA_EJEMPLO, SimuladorJuego } from './simulador/simulador';

function vistaEn(pasos: number): VistaTablero {
  const sim = new SimuladorJuego();
  sim.crearPartida(PARTIDA_EJEMPLO, 'p1');
  sim.irAEscena(pasos);
  const v = sim.vista('Tablero').payload as VistaTablero;
  sim.cerrar();
  return v;
}

const con = (v: VistaTablero, cambios: Partial<VistaTablero['comun']>): VistaTablero => ({ ...v, comun: { ...v.comun, ...cambios } });

describe('emocionesDe', () => {
  it('sin vista anterior no hay reacciones, solo el estado de fondo', () => {
    const r = emocionesDe(null, vistaEn(7));
    expect(r.pulso).toEqual({});
    expect(r.base).toEqual({ A: 'espera', B: 'espera' });
  });

  it('en pausa los dos duermen', () => {
    expect(emocionesDe(null, con(vistaEn(7), { pausa: 'Operativa' })).base).toEqual({ A: 'pausa', B: 'pausa' });
  });

  it('en el robo, el que roba pone cara de ladrón y el que perdió el turno dice ay', () => {
    const v = vistaEn(12);
    const { base } = emocionesDe(null, con(v, { fase: 'Robo' }));
    const controla = v.comun.a.enControl ? 'A' : 'B';
    expect(base[controla === 'A' ? 'B' : 'A']).toBe('ladron');
    expect(base[controla]).toBe('ay');
  });

  it('al terminar, el ganador celebra y el otro se pone triste', () => {
    const v = vistaEn(7);
    const { base } = emocionesDe(null, con(v, { fase: 'Terminada', ganador: 'B' }));
    expect(base).toEqual({ A: 'triste', B: 'celebra' });
  });

  it('un empate al terminar deja a los dos contentos', () => {
    const v = vistaEn(7);
    const { base } = emocionesDe(null, con(v, { fase: 'Terminada', ganador: null, a: { ...v.comun.a, puntos: 50 }, b: { ...v.comun.b, puntos: 50 } }));
    expect(base).toEqual({ A: 'feliz', B: 'feliz' });
  });

  it('un fallo nuevo hace decir ay al equipo que falló; el mismo id no se repite', () => {
    const antes = vistaEn(7);
    const fallo: VistaTablero = { ...antes, fallo: { id: 5, tipo: 'Robo', equipo: 'B' } };
    expect(emocionesDe(antes, fallo).pulso.B).toBe('ay');
    expect(emocionesDe(fallo, { ...fallo }).pulso).toEqual({});
  });

  it('el equipo que cobra el banco celebra', () => {
    const antes = vistaEn(13);
    const v = vistaEn(14);
    const r = emocionesDe(antes, v);
    const subio = v.comun.a.puntos > antes.comun.a.puntos ? 'A' : 'B';
    expect(r.pulso[subio]).toBe('celebra');
  });

  it('un acierto pone contento al equipo que tiene el control', () => {
    const antes = vistaEn(7);
    const mas: VistaTablero = {
      ...antes,
      comun: { ...antes.comun },
      casillas: antes.casillas.map((c, i) => (i === antes.casillas.findIndex((x) => !x.revelada) ? { ...c, revelada: true } : c)),
    };
    const actor = antes.comun.a.enControl ? 'A' : antes.comun.b.enControl ? 'B' : antes.comun.primeroEnCara;
    if (actor) expect(emocionesDe(antes, mas).pulso[actor]).toBe('feliz');
  });
});
