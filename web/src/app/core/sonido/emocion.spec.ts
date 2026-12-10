import { CUE_POR_ESTADO, CueEmocion, planEmocion, TONO_AVATAR, tonoDeAvatar } from './emocion';

const CUES: CueEmocion[] = ['yuju', 'yujuuu', 'ay', 'umm', 'hmm', 'jeje', 'oh', 'zzz'];
const medio = () => 0.5;

describe('planEmocion', () => {
  it('cada estado (salvo espera) tiene un cue y cada cue tiene un plan con algo que sonar', () => {
    expect(CUE_POR_ESTADO.espera).toBeNull();
    for (const c of CUES) {
      const p = planEmocion(c, 1, medio);
      expect(p.voces.length + p.soplos.length).toBeGreaterThan(0);
    }
    expect(Object.values(CUE_POR_ESTADO).filter(Boolean).sort()).toEqual([...CUES].sort());
  });

  it('frecuencias y duraciones razonables y volumen conservador', () => {
    for (const c of CUES) {
      for (const v of planEmocion(c, 1.25, () => 0.99).voces) {
        expect(v.f0).toBeGreaterThan(100);
        expect(v.f0).toBeLessThan(1500);
        expect(v.f1).toBeGreaterThan(100);
        expect(v.f1).toBeLessThan(1500);
        expect(v.ini + v.dur).toBeLessThan(1.6);
        expect(v.pico).toBeLessThanOrEqual(0.6);
      }
    }
  });

  it('el avatar cambia el tono en proporción', () => {
    const a = planEmocion('yuju', TONO_AVATAR.chamaco, medio).voces[0].f0;
    const b = planEmocion('yuju', TONO_AVATAR.estrella, medio).voces[0].f0;
    const c = planEmocion('yuju', TONO_AVATAR.pastilla, medio).voces[0].f0;
    expect(b / a).toBeCloseTo(1.25);
    expect(c / a).toBeCloseTo(0.85);
    expect(tonoDeAvatar('nope')).toBe(1);
    expect(tonoDeAvatar()).toBe(1);
  });

  it('varía un poco en cada reproducción pero poco (±3 % tono, ±10 % duración)', () => {
    const bajo = planEmocion('ay', 1, () => 0).voces[0];
    const alto = planEmocion('ay', 1, () => 0.999).voces[0];
    expect(alto.f0).toBeGreaterThan(bajo.f0);
    expect(alto.dur).toBeGreaterThan(bajo.dur);
    expect(alto.f0 / bajo.f0).toBeLessThan(1.07);
    expect(alto.dur / bajo.dur).toBeLessThan(1.25);
  });

  it('las direcciones del glissando son las pedidas', () => {
    const [n1, n2] = planEmocion('yuju', 1, medio).voces;
    expect(n2.f0).toBeGreaterThan(n1.f0);
    expect(n2.f1).toBeGreaterThan(n2.f0);
    const ay = planEmocion('ay', 1, medio).voces[0];
    expect(ay.f1).toBeLessThan(ay.f0);
    const umm = planEmocion('umm', 1, medio).voces[0];
    expect(umm.f1).toBeLessThan(umm.f0);
    const oh = planEmocion('oh', 1, medio).voces[0];
    expect(oh.f1).toBeGreaterThan(oh.f0 * 1.5);
    expect(planEmocion('yujuuu', 1, medio).voces.length).toBe(3);
    expect(planEmocion('yujuuu', 1, medio).soplos.length).toBe(2);
  });
});
