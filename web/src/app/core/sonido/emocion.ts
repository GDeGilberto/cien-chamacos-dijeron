import { Cue } from './cues';

/** Estados del avatar. El avatar no habla: cada estado puede acompañarse con un sonido corto (o con ninguno). */
export type EstadoAvatar =
  | 'espera'
  | 'feliz'
  | 'celebra'
  | 'ay'
  | 'triste'
  | 'pensando'
  | 'ladron'
  | 'sorpresa'
  | 'pausa';

/** Cues de emoción (un subconjunto de `Cue`). */
export type CueEmocion = 'yuju' | 'yujuuu' | 'ay' | 'umm' | 'hmm' | 'jeje' | 'oh' | 'zzz';

/** Estado -> cue. Un solo lugar: 'espera' no suena (null). */
export const CUE_POR_ESTADO: Readonly<Record<EstadoAvatar, CueEmocion | null>> = {
  espera: null,
  feliz: 'yuju',
  celebra: 'yujuuu',
  ay: 'ay',
  triste: 'umm',
  pensando: 'hmm',
  ladron: 'jeje',
  sorpresa: 'oh',
  pausa: 'zzz',
};

export type AvatarId =
  | 'chamaco'
  | 'bolita'
  | 'nube'
  | 'estrella'
  | 'gota'
  | 'panal'
  | 'pastilla'
  | 'arbolito';

/** Multiplicador de frecuencia por avatar: cada uno suena un poco más agudo o grave. */
export const TONO_AVATAR: Readonly<Record<AvatarId, number>> = {
  chamaco: 1.0,
  bolita: 1.12,
  nube: 0.9,
  estrella: 1.25,
  gota: 1.05,
  panal: 0.95,
  pastilla: 0.85,
  arbolito: 1.18,
};

export function tonoDeAvatar(avatar?: string): number {
  return (avatar && (TONO_AVATAR as Record<string, number>)[avatar]) || 1;
}

/** Una nota de «voz»: oscilador rico + formantes paso-banda en paralelo, con glissando y vibrato opcional. */
export interface Voz {
  /** Segundos desde el inicio del cue. */
  ini: number;
  dur: number;
  /** Frecuencia inicial y final (Hz): el glissando es exponencial. */
  f0: number;
  f1: number;
  onda: OscillatorType;
  pico: number;
  /** Ataque en segundos (rampa, sin clic). */
  ataque: number;
  /** Vibrato: velocidad (Hz) y profundidad (fracción de la frecuencia). */
  vibHz?: number;
  vibProf?: number;
  /** Formantes: [frecuencia, Q, ganancia]. */
  formantes: readonly (readonly [number, number, number])[];
}

/** Ráfaga de ruido filtrado (palmas, respiración). */
export interface Soplo {
  ini: number;
  dur: number;
  pico: number;
  filtro: BiquadFilterType;
  f0: number;
  f1: number;
  q: number;
  ataque: number;
}

export interface PlanEmocion {
  voces: Voz[];
  soplos: Soplo[];
}

// Formantes sencillos (F1, F2) por vocal. Q moderada para que suene a «voz» y no a silbido.
const U: Voz['formantes'] = [[330, 5, 1], [800, 6, 0.5]];
const A: Voz['formantes'] = [[750, 5, 1], [1250, 6, 0.6]];
const M: Voz['formantes'] = [[260, 5, 1], [1000, 6, 0.3]];
const O: Voz['formantes'] = [[480, 5, 1], [850, 6, 0.55]];
const E: Voz['formantes'] = [[420, 5, 1], [1950, 7, 0.5]];

/**
 * Diseña el cue como datos puros (sin Web Audio): el sintetizador solo lo toca. Así se puede probar el tono y la variación.
 * `tono` multiplica todas las frecuencias (avatar); `azar` devuelve [0,1) para variar tono y duración un poco cada vez.
 */
export function planEmocion(cue: CueEmocion, tono = 1, azar: () => number = Math.random): PlanEmocion {
  const fT = tono * (1 + (azar() - 0.5) * 0.06); // ±3 % de tono
  const dT = 1 + (azar() - 0.5) * 0.2; // ±10 % de duración
  const v = (
    ini: number,
    dur: number,
    f0: number,
    f1: number,
    formantes: Voz['formantes'],
    extra: Partial<Voz> = {},
  ): Voz => ({
    ini: ini * dT,
    dur: dur * dT,
    f0: f0 * fT,
    f1: f1 * fT,
    onda: 'sawtooth',
    pico: 0.5,
    ataque: 0.02,
    formantes,
    ...extra,
  });
  const palma = (ini: number): Soplo => ({
    ini: ini * dT,
    dur: 0.06,
    pico: 0.1,
    filtro: 'bandpass',
    f0: 1500 + azar() * 1200,
    f1: 1500 + azar() * 1200,
    q: 1,
    ataque: 0.003,
  });

  switch (cue) {
    case 'yuju': // dos notas brillantes que suben
      return {
        voces: [v(0, 0.13, 540, 640, U), v(0.15, 0.26, 800, 1080, U, { pico: 0.45 })],
        soplos: [],
      };
    case 'yujuuu': // tres notas que suben, la última sostenida, y dos palmas suaves
      return {
        voces: [
          v(0, 0.12, 520, 600, U),
          v(0.14, 0.12, 680, 780, U),
          v(0.28, 0.7, 880, 1000, U, { vibHz: 5.5, vibProf: 0.012, ataque: 0.03 }),
        ],
        soplos: [palma(0.5), palma(0.66)],
      };
    case 'ay': // nota que cae rápido con temblor
      return {
        voces: [v(0, 0.42, 720, 340, A, { vibHz: 9, vibProf: 0.03, pico: 0.5 })],
        soplos: [],
      };
    case 'umm': // grave, baja despacio, vibrato lento
      return {
        voces: [v(0, 0.95, 200, 135, M, { vibHz: 4, vibProf: 0.015, ataque: 0.06, pico: 0.55 })],
        soplos: [],
      };
    case 'hmm': // nota media con vibrato suave
      return {
        voces: [v(0, 0.6, 270, 255, M, { vibHz: 5, vibProf: 0.012, ataque: 0.05, pico: 0.5 })],
        soplos: [],
      };
    case 'jeje': // dos notas cortas, traviesas (staccato)
      return {
        voces: [
          v(0, 0.08, 520, 470, E, { ataque: 0.01 }),
          v(0.14, 0.09, 600, 530, E, { ataque: 0.01 }),
        ],
        soplos: [],
      };
    case 'oh': // salto rápido hacia arriba
      return { voces: [v(0, 0.3, 330, 660, O, { ataque: 0.015 })], soplos: [] };
    case 'zzz': // respiración suave: ruido con filtro que sube y baja, muy bajito
      return {
        voces: [],
        soplos: [
          { ini: 0, dur: 0.7, pico: 0.05, filtro: 'bandpass', f0: 500, f1: 900, q: 0.8, ataque: 0.3 },
        ],
      };
  }
}

export function esCueEmocion(cue: Cue | CueEmocion): cue is CueEmocion {
  return ['yuju', 'yujuuu', 'ay', 'umm', 'hmm', 'jeje', 'oh', 'zzz'].includes(cue);
}
