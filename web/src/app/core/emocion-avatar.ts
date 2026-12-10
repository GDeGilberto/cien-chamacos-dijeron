import { Equipo, VistaTablero } from './contratos';
import { detectarCues } from './sonido/cues';
import type { EstadoAvatar } from './sonido/emocion';

const EQUIPOS: Equipo[] = ['A', 'B'];
const rival = (e: Equipo): Equipo => (e === 'A' ? 'B' : 'A');

/**
 * Cara a cara y desempate: los dos quieren ganar (pensando) hasta que alguien presiona; el que ganó el botón se alegra y
 * el rival se queja; luego el que responde piensa y el otro espera; si nadie acierta, los dos dicen ay.
 */
function caraACara(c: VistaTablero['comun'], base: Record<Equipo, EstadoAvatar>) {
  const ms = c.muerteSubita;
  const primero = c.primeroEnCara;
  if (ms) {
    base[ms.habla] = 'pensando';
    base[rival(ms.habla)] = 'espera';
  } else if (!primero) {
    base.A = base.B = 'pensando';
  } else if (c.intentos.length >= 2 && c.intentos.every((i) => i.noEsta)) {
    base.A = base.B = 'ay';
  } else if (c.intentos.length === 0) {
    base[primero] = 'feliz';
    base[rival(primero)] = 'ay';
  } else {
    base[rival(primero)] = 'pensando';
    base[primero] = 'espera';
  }
}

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
  } else if (c.fase === 'CaraACara' || c.fase === 'Desempate') {
    caraACara(c, base);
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
  // Control decidido (fin del cara a cara): el que se queda con el control celebra y el otro se pone triste.
  if ((antes.comun.fase === 'CaraACara' || antes.comun.fase === 'Desempate') && c.fase === 'Control') {
    const control: Equipo = c.a.enControl ? 'A' : 'B';
    pulso[control] = 'celebra';
    pulso[rival(control)] = 'triste';
  }
  // Cobro del banco: el que sube puntos celebra y el otro se pone triste.
  if (c.fase === 'FinRonda') {
    for (const e of EQUIPOS) {
      const sube = c[e === 'A' ? 'a' : 'b'].puntos > antes.comun[e === 'A' ? 'a' : 'b'].puntos;
      if (sube) {
        pulso[e] = 'celebra';
        pulso[rival(e)] = 'triste';
      }
    }
  }
  return { base, pulso };
}
