import { VistaTablero } from '../contratos';
import { PARTIDA_EJEMPLO, SimuladorJuego } from '../simulador/simulador';
import { detectarCues, segundoDeTic } from './cues';

function vistaEn(pasos: number): VistaTablero {
  const sim = new SimuladorJuego();
  sim.crearPartida(PARTIDA_EJEMPLO, 'p1');
  sim.irAEscena(pasos);
  const v = sim.vista('Tablero').payload as VistaTablero;
  sim.cerrar();
  return v;
}

describe('detectarCues', () => {
  it('no suena nada sin vista anterior (primera carga o reconexión)', () => {
    expect(detectarCues(null, vistaEn(7))).toEqual([]);
    expect(detectarCues(vistaEn(7), null)).toEqual([]);
  });

  it('no suena nada si la vista no cambió', () => {
    expect(detectarCues(vistaEn(7), vistaEn(7))).toEqual([]);
  });

  it('suena el cobro al entrar al fin de ronda y la sirena al entrar al robo', () => {
    expect(detectarCues(vistaEn(13), vistaEn(14))).toContain('cobro');
    expect(detectarCues(vistaEn(12), vistaEn(13))).toContain('robo');
  });

  it('suena el acierto cuando se revela una casilla en la ronda', () => {
    const base = vistaEn(7);
    const mas: VistaTablero = {
      ...base,
      casillas: base.casillas.map((c, i) =>
        i === base.casillas.findIndex((x) => !x.revelada)
          ? { ...c, revelada: true, texto: 'x', puntos: 5 }
          : c,
      ),
    };
    expect(detectarCues(base, mas)).toContain('acierto');
  });

  it('suena el buzzer cuando sube el contador de X, y no el acierto', () => {
    const base = vistaEn(7);
    const cues = detectarCues(base, { ...base, comun: { ...base.comun, xs: base.comun.xs + 1 } });
    expect(cues).toContain('x');
    expect(cues).not.toContain('acierto');
  });

  it('no suena nada si es otra partida', () => {
    const base = vistaEn(13);
    const otra = { ...vistaEn(14), comun: { ...vistaEn(14).comun, partidaId: 'otra' } };
    expect(detectarCues(base, otra)).toEqual([]);
  });
});

describe('segundoDeTic', () => {
  it('marca 3, 2 y 1 en los últimos 3 s y nada fuera', () => {
    expect(segundoDeTic(3000)).toBe(3);
    expect(segundoDeTic(2500)).toBe(3);
    expect(segundoDeTic(2000)).toBe(2);
    expect(segundoDeTic(1)).toBe(1);
    expect(segundoDeTic(3001)).toBeNull();
    expect(segundoDeTic(0)).toBeNull();
    expect(segundoDeTic(null)).toBeNull();
  });
});
