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

  describe('cara a cara y desempate', () => {
    const cara = (cambios: Partial<VistaTablero['comun']> = {}) => con(vistaEn(2), { fase: 'CaraACara', primeroEnCara: null, intentos: [], muerteSubita: null, ...cambios });
    const intento = (equipo: 'A' | 'B', noEsta: boolean) => ({ equipo, jugador: 'x', noEsta, numero: null, texto: null, puntos: null });

    it('con los botones abiertos los dos piensan, también en el desempate (¡EMPATE!)', () => {
      expect(emocionesDe(null, cara()).base).toEqual({ A: 'pensando', B: 'pensando' });
      expect(emocionesDe(null, cara({ fase: 'Desempate' })).base).toEqual({ A: 'pensando', B: 'pensando' });
    });

    it('quien ganó el botón se alegra y el rival dice ay', () => {
      expect(emocionesDe(null, cara({ primeroEnCara: 'B' })).base).toEqual({ A: 'ay', B: 'feliz' });
    });

    it('responde el rival: el que responde piensa y el otro espera', () => {
      const r = emocionesDe(null, cara({ primeroEnCara: 'A', intentos: [intento('A', true)] }));
      expect(r.base).toEqual({ A: 'espera', B: 'pensando' });
    });

    it('si nadie acertó los dos dicen ay', () => {
      const r = emocionesDe(null, cara({ primeroEnCara: 'A', intentos: [intento('A', true), intento('B', true)] }));
      expect(r.base).toEqual({ A: 'ay', B: 'ay' });
    });

    it('en la muerte súbita piensa el que habla y el otro espera', () => {
      const r = emocionesDe(null, cara({ primeroEnCara: 'A', muerteSubita: { habla: 'B' } as VistaTablero['comun']['muerteSubita'] }));
      expect(r.base).toEqual({ A: 'espera', B: 'pensando' });
    });

    it('al decidirse el control, el que se queda celebra y el otro se pone triste', () => {
      const antes = cara({ primeroEnCara: 'A' });
      const v = vistaEn(7);
      const control = v.comun.a.enControl ? 'A' : 'B';
      const r = emocionesDe(antes, v);
      expect(r.pulso[control]).toBe('celebra');
      expect(r.pulso[control === 'A' ? 'B' : 'A']).toBe('triste');
    });
  });

  it('al cobrar el banco, el que sube celebra y el otro se pone triste', () => {
    const antes = vistaEn(13);
    const v = vistaEn(14);
    const subio = v.comun.a.puntos > antes.comun.a.puntos ? 'A' : 'B';
    expect(emocionesDe(antes, v).pulso[subio === 'A' ? 'B' : 'A']).toBe('triste');
  });

  it('en la pausa y en un empate de la partida terminada no hay ganador ni perdedor', () => {
    const v = vistaEn(7);
    expect(emocionesDe(null, con(v, { pausa: 'Sistema', fase: 'CaraACara' })).base).toEqual({ A: 'pausa', B: 'pausa' });
  });
});
