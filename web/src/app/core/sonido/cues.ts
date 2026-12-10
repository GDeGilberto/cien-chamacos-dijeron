import { VistaTablero } from '../contratos';
import type { CueEmocion } from './emocion';

/** Cada sonido que el tablero sabe hacer. Los eventos de la vista se traducen a estos nombres (sin tocar el audio). */
export type Cue =
  | 'acierto'
  | 'x'
  | 'boton'
  | 'robo'
  | 'tic'
  | 'cobro'
  | 'fanfarria'
  | 'inicioRonda'
  | 'aplausos'
  | 'pausa'
  | CueEmocion;

/** Cuántas casillas reveladas hay (las del cierre de ronda no cuentan: ahí no se acierta nada). */
function reveladas(v: VistaTablero): number {
  return v.casillas.filter((c) => c.revelada).length;
}

/**
 * Traduce el paso de una vista a la siguiente en sonidos. Función pura: no oye nada, solo decide.
 * Sin vista anterior (primera carga o reconexión) no suena nada para no repetir lo ya ocurrido.
 */
export function detectarCues(antes: VistaTablero | null, ahora: VistaTablero | null): Cue[] {
  if (!antes || !ahora) return [];
  const a = antes.comun;
  const n = ahora.comun;
  if (a.partidaId !== n.partidaId) return [];
  const cues: Cue[] = [];

  if (n.ronda && a.ronda && n.ronda.numero > a.ronda.numero && n.ronda.numero > 0)
    cues.push('inicioRonda');
  if (!a.primeroEnCara && n.primeroEnCara && (n.fase === 'CaraACara' || n.fase === 'Desempate'))
    cues.push('boton');
  // Equivocarse (buzzer): el servidor marca cada fallo con un id que solo crece (D-39: X de turno, "No está" en el
  // cara a cara y robo fallado). Se conservan también el contador de X y el intento "no está" por si la vista no trae `fallo`.
  const fallosCara = (v: VistaTablero) => v.comun.intentos.filter((i) => i.noEsta).length;
  const idFallo = (v: VistaTablero) => v.fallo?.id ?? 0;
  if (idFallo(ahora) > idFallo(antes) || n.xs > a.xs || fallosCara(ahora) > fallosCara(antes)) cues.push('x');
  if (n.pausa && !a.pausa) cues.push('pausa');
  if (n.fase === 'Robo' && a.fase !== 'Robo') cues.push('robo');
  if (n.fase !== 'FinRonda' && reveladas(ahora) > reveladas(antes) && n.xs <= a.xs)
    cues.push('acierto');
  if (n.fase === 'FinRonda' && a.fase !== 'FinRonda') {
    cues.push('cobro');
    if (n.a.puntos !== a.a.puntos || n.b.puntos !== a.b.puntos) cues.push('aplausos');
  }
  if (n.fase === 'Terminada' && a.fase !== 'Terminada') cues.push('fanfarria');
  return cues;
}

/**
 * Segundo del tic-tac (3, 2 o 1) que toca con `restanteMs` en el reloj, o null si todavía no es hora
 * o el reloj no corre. Cada segundo suena una sola vez: el servicio guarda el último que sonó.
 */
export function segundoDeTic(restanteMs: number | null): 3 | 2 | 1 | null {
  if (restanteMs === null || restanteMs <= 0 || restanteMs > 3000) return null;
  return Math.ceil(restanteMs / 1000) as 3 | 2 | 1;
}
