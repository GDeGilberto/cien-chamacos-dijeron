import { Equipo, VistaTablero } from './contratos';
import { detectarCues } from './sonido/cues';
import type { EstadoAvatar } from './sonido/emocion';

const EQUIPOS: Equipo[] = ['A', 'B'];
const rival = (e: Equipo): Equipo => (e === 'A' ? 'B' : 'A');

/**
 * Emoción de cada avatar a partir de la vista del tablero: cada suceso del juego es una emoción del equipo (D-48).
 * Función pura (no oye ni anima nada).
 *
 * - `base`: el estado que se mantiene mientras dura la situación (pausa, robo, final de la partida).
 * - `pulso`: la reacción breve a un suceso concreto (acierto, X, cobro de la ronda); el servicio la deja unos segundos.
 *
 * Sin vista anterior (primera carga o reconexión) no hay pulso: no se repite lo que ya pasó.
 */
export function emocionesDe(
  antes: VistaTablero | null,
  ahora: VistaTablero,
): { base: Record<Equipo, EstadoAvatar>; pulso: Partial<Record<Equipo, EstadoAvatar>> } {
  const c = ahora.comun;
  const base: Record<Equipo, EstadoAvatar> = { A: 'espera', B: 'espera' };

  if (c.pausa) {
    base.A = base.B = 'pausa';
  } else if (c.fase === 'Terminada') {
    const a = c.a.puntos;
    const b = c.b.puntos;
    const ganador: Equipo | null = c.ganador ?? (a === b ? null : a > b ? 'A' : 'B');
    if (ganador) {
      base[ganador] = 'celebra';
      base[rival(ganador)] = 'triste';
    } else {
      base.A = base.B = 'feliz';
    }
  } else if (c.fase === 'Robo') {
    // Quien conserva el control ya no puede sumar; el rival intenta robar el banco.
    const ladron: Equipo = c.a.enControl ? 'B' : 'A';
    base[ladron] = 'ladron';
    base[rival(ladron)] = 'ay';
  }

  const pulso: Partial<Record<Equipo, EstadoAvatar>> = {};
  if (!antes || antes.comun.partidaId !== c.partidaId) return { base, pulso };

  const cues = detectarCues(antes, ahora);
  // Quién actúa: el que tiene el control; en el cara a cara, el que ganó el botón.
  const actor: Equipo | null = c.a.enControl ? 'A' : c.b.enControl ? 'B' : c.primeroEnCara;
  const fallo = ahora.fallo && ahora.fallo.id > (antes.fallo?.id ?? 0) ? ahora.fallo : null;

  if (cues.includes('acierto') && actor) pulso[actor] = 'feliz';
  if (cues.includes('x')) {
    const quien = fallo?.equipo ?? actor;
    if (quien) pulso[quien] = 'ay';
  }
  if (cues.includes('aplausos')) {
    for (const e of EQUIPOS) {
      const sube = c[e === 'A' ? 'a' : 'b'].puntos > antes.comun[e === 'A' ? 'a' : 'b'].puntos;
      if (sube) pulso[e] = 'celebra';
    }
  }
  return { base, pulso };
}
