// Datos del avatar animado. Todo sale de la guía «Cien Chamacos Dijeron - avatares, guía de creación»
// (vault) y de Figma (archivo 4o64VhKvbDRY2zT4sljuxi, página 02 Componentes). Lienzo de 320 × 320.
// Para ampliar: añade una silueta a SILUETAS o un estado a ESTADOS; la plantilla no cambia.

import type { AvatarId } from '../../../core/apariencia';
export type { AvatarId } from '../../../core/apariencia';
export type AvatarEstado = 'espera' | 'feliz' | 'celebra' | 'ay' | 'triste' | 'pensando' | 'ladron' | 'sorpresa' | 'pausa';

export const AVATAR_IDS: readonly AvatarId[] = ['chamaco', 'bolita', 'nube', 'estrella', 'gota', 'panal', 'pastilla', 'arbolito'];
export const AVATAR_ESTADOS: readonly AvatarEstado[] = [
  'espera', 'feliz', 'celebra', 'ay', 'triste', 'pensando', 'ladron', 'sorpresa', 'pausa',
];

/** Color de cuerpo por defecto: oro de la guía. */
export const COLOR_CUERPO_DEFECTO = '#FFC62B';

/** Colores con nombre; apuntan a los tokens CSS de `src/styles/_tokens.scss` (variables de Figma). */
export type Tinta = 'tinta' | 'crema' | 'oro' | 'rojo' | 'rojoClaro' | 'cian' | 'ambar';
export const TINTAS: Record<Tinta, string> = {
  tinta: 'var(--color-indigo-975)', // color/indigo/975: ojos y boca
  crema: 'var(--color-cream-50)', // color/cream/50: brillo y rendijas del antifaz
  oro: 'var(--color-gold-300)', // color/gold/300: destellos
  rojo: 'var(--color-red-500)', // color/red/500: pompón
  rojoClaro: 'var(--color-red-400)', // color/red/400: lengua
  cian: 'var(--color-cyan-400)', // color/cyan/400: gotas
  ambar: 'var(--color-amber-600)', // color/amber/600: tallo del pompón
};

/** Rosa de las mejillas (guía: #FF7399, mezcla Multiply, opacidad 0.7). No hay token equivalente. */
export const COLOR_MEJILLA = '#FF7399';

/** Una forma SVG: relleno y/o trazo (los trazos siempre con extremos redondos). */
export interface Forma {
  d: string;
  relleno?: Tinta;
  trazo?: Tinta;
  grosor?: number;
  opacidad?: number;
}

// ---------- Ayudas geométricas (equivalen al código reutilizable de la guía) ----------

const f = (n: number) => +n.toFixed(1);

export const circulo = (cx: number, cy: number, r: number) =>
  `M ${f(cx - r)} ${f(cy)} A ${r} ${r} 0 1 1 ${f(cx + r)} ${f(cy)} A ${r} ${r} 0 1 1 ${f(cx - r)} ${f(cy)} Z`;

export const rectRedondo = (x: number, y: number, w: number, h: number, r: number) =>
  `M ${x + r} ${y} H ${x + w - r} A ${r} ${r} 0 0 1 ${x + w} ${y + r} V ${y + h - r} A ${r} ${r} 0 0 1 ${x + w - r} ${y + h} ` +
  `H ${x + r} A ${r} ${r} 0 0 1 ${x} ${y + h - r} V ${y + r} A ${r} ${r} 0 0 1 ${x + r} ${y} Z`;

/** Polígono con esquinas redondeadas (curvas Q), igual que `rpoly` de la guía. */
export function poligonoRedondo(pts: [number, number][], r: number): string {
  const n = pts.length;
  let d = '';
  for (let i = 0; i < n; i++) {
    const P = pts[i], A = pts[(i - 1 + n) % n], B = pts[(i + 1) % n];
    const ta = Math.min(r / Math.hypot(A[0] - P[0], A[1] - P[1]), 0.5);
    const tb = Math.min(r / Math.hypot(B[0] - P[0], B[1] - P[1]), 0.5);
    const s = [P[0] + (A[0] - P[0]) * ta, P[1] + (A[1] - P[1]) * ta];
    const e = [P[0] + (B[0] - P[0]) * tb, P[1] + (B[1] - P[1]) * tb];
    d += `${i === 0 ? 'M' : 'L'} ${f(s[0])} ${f(s[1])} Q ${f(P[0])} ${f(P[1])} ${f(e[0])} ${f(e[1])} `;
  }
  return d + 'Z';
}

export const ngon = (cx: number, cy: number, R: number, n: number, inicio: number): [number, number][] =>
  Array.from({ length: n }, (_, k) => {
    const a = ((inicio + (k * 360) / n) * Math.PI) / 180;
    return [cx + R * Math.cos(a), cy + R * Math.sin(a)];
  });

export const puntasEstrella = (cx: number, cy: number, R: number, r: number): [number, number][] =>
  Array.from({ length: 10 }, (_, k) => {
    const a = ((-90 + k * 36) * Math.PI) / 180;
    const rr = k % 2 === 0 ? R : r;
    return [cx + rr * Math.cos(a), cy + rr * Math.sin(a)];
  });

// ---------- Siluetas ----------

export interface Silueta {
  /** Cuerpo: una sola capa (se llama `Cuerpo` en Figma) rellena con el color del equipo. */
  cuerpo: string;
  /** Brillo: trazo corto crema (grosor 9, opacidad 0.55) arriba a la izquierda. */
  brillo: string;
  /** Adorno opcional (pompón o estrella de copete) y el punto sobre el que se dobla. */
  adorno?: { formas: Forma[]; pivote: [number, number] };
  /** Cara: punto de ojos (160,150) cae en (x, y) y se escala `s`. Tabla «Silueta y posición de la cara» de la guía. */
  cara: { x: number; y: number; s: number };
}

export const SILUETAS: Record<AvatarId, Silueta> = {
  // Rectángulo 220 × 195, radio 78, pompón rojo con tallo.
  chamaco: {
    cuerpo: rectRedondo(50, 72, 220, 195, 78),
    brillo: 'M 84 126 Q 86 106 106 98',
    adorno: {
      pivote: [160, 76],
      formas: [
        { d: 'M 160 76 L 160 48', trazo: 'ambar', grosor: 6 },
        { d: circulo(160, 38, 13), relleno: 'rojo' },
      ],
    },
    cara: { x: 160, y: 150, s: 1 },
  },
  // Elipse 210 × 210 en (55, 67).
  bolita: {
    cuerpo: circulo(160, 172, 105),
    brillo: 'M 92 136 Q 98 112 122 100',
    cara: { x: 160, y: 160, s: 1 },
  },
  // Unión de un rectángulo redondeado y 3 círculos (los subtrazados se funden con relleno nonzero).
  nube: {
    cuerpo: [rectRedondo(66, 150, 188, 100, 50), circulo(112, 160, 48), circulo(166, 126, 60), circulo(220, 162, 44)].join(' '),
    brillo: 'M 100 138 Q 106 116 128 108',
    cara: { x: 160, y: 184, s: 0.92 },
  },
  // Estrella de 5 puntas (R 128, r 76), esquinas redondeadas 20.
  estrella: {
    cuerpo: poligonoRedondo(puntasEstrella(160, 172, 128, 76), 20),
    brillo: 'M 128 98 Q 134 84 148 78',
    cara: { x: 160, y: 178, s: 0.8 },
  },
  // Trazo con curvas Q, punta en (160, 48).
  gota: {
    cuerpo:
      'M 160 48 Q 215 120 255 185 Q 275 250 215 268 Q 160 285 105 268 Q 45 250 65 185 Q 105 120 160 48 Z',
    brillo: 'M 100 206 Q 104 186 120 172',
    cara: { x: 160, y: 200, s: 0.92 },
  },
  // Hexágono de radio 118, esquinas 30.
  panal: {
    cuerpo: poligonoRedondo(ngon(160, 172, 118, 6, -90), 30),
    brillo: 'M 90 120 Q 94 104 110 96',
    cara: { x: 160, y: 174, s: 0.95 },
  },
  // Rectángulo 264 × 160, radio 80.
  pastilla: {
    cuerpo: rectRedondo(28, 95, 264, 160, 80),
    brillo: 'M 70 134 Q 74 118 92 112',
    cara: { x: 160, y: 178, s: 0.9 },
  },
  // Pino de 3 niveles, esquinas 16, estrella de copete.
  arbolito: {
    cuerpo: poligonoRedondo(
      [[160, 56], [212, 128], [186, 128], [238, 198], [208, 198], [270, 264], [50, 264], [112, 198], [82, 198], [134, 128], [108, 128]],
      16,
    ),
    brillo: 'M 136 116 Q 142 96 154 88',
    adorno: {
      pivote: [160, 56],
      formas: [{ d: poligonoRedondo(puntasEstrella(160, 42, 22, 10), 4), relleno: 'oro' }],
    },
    cara: { x: 160, y: 208, s: 0.78 },
  },
};

// ---------- Estados ----------

export interface Postura {
  /** Desplazamiento vertical en px del lienzo (Triste y Pausa bajan 8). */
  dy?: number;
  /** Inclinación en grados (Ay 7°, Pensando −6°, Ladrón 4°). */
  rot?: number;
  /** Aplastado/estirado (Ay se aplasta). */
  sx?: number;
  sy?: number;
}

export interface EstadoDatos {
  /** Ojos: líneas con trazo grueso y extremos redondos (un ojo de píldora es `M x y1 L x y2`). */
  ojos: Forma[];
  /** Antifaz oscuro detrás de los ojos (solo Ladrón). */
  antifaz?: string;
  /** Boca (y lengua si la tiene). */
  boca: Forma[];
  /** Extras que se mueven con la cara (gota de sudor, lágrima). */
  extrasCara: Forma[];
  /** Extras que se inclinan con el cuerpo pero no escalan con la cara (destello). */
  extrasCuerpo: Forma[];
  /** Extras fuera de `Personaje`: no se inclinan con el cuerpo (confeti, burbujas). */
  extrasEscena: Forma[];
  /** Pose fija (se alcanza con transición suave). */
  postura: Postura;
  /** Los ojos son píldoras: pueden parpadear. */
  parpadea: boolean;
}

const ojo = (d: string, grosor: number, color: Tinta = 'tinta'): Forma => ({ d, trazo: color, grosor });
const gota = (cx: number, cy: number): Forma => ({
  d: `M ${cx} ${cy - 16} Q ${cx + 14} ${cy + 2} ${cx + 8} ${cy + 12} Q ${cx} ${cy + 20} ${cx - 8} ${cy + 12} Q ${cx - 14} ${cy + 2} ${cx} ${cy - 16} Z`,
  relleno: 'cian',
});
const destello = (cx: number, cy: number, r: number): Forma => ({
  d: `M ${cx} ${cy - r} Q ${cx + 2} ${cy - 2} ${cx + r} ${cy} Q ${cx + 2} ${cy + 2} ${cx} ${cy + r} Q ${cx - 2} ${cy + 2} ${cx - r} ${cy} Q ${cx - 2} ${cy - 2} ${cx} ${cy - r} Z`,
  relleno: 'oro',
});
const trazoBoca = (d: string, grosor = 8): Forma => ({ d, trazo: 'tinta', grosor });

const SIN: Forma[] = [];

/** Cara en coordenadas base: ojos en y = 150 (x = 122 y 198), boca en y = 202, mejillas en (86,182) y (198,182) de 36 × 20. */
export const ESTADOS: Record<AvatarEstado, EstadoDatos> = {
  // Píldoras rectas de 32 de largo, grosor 26; sonrisa chica.
  espera: {
    ojos: [ojo('M 122 134 L 122 166', 26), ojo('M 198 134 L 198 166', 26)],
    boca: [trazoBoca('M 148 202 Q 160 212 172 202')],
    extrasCara: SIN, extrasCuerpo: SIN, extrasEscena: SIN,
    postura: {}, parpadea: true,
  },
  // Arcos ^ (grosor 11), boca abierta con lengua, destello dorado.
  feliz: {
    ojos: [ojo('M 108 160 Q 122 138 136 160', 11), ojo('M 184 160 Q 198 138 212 160', 11)],
    boca: [
      { d: 'M 140 196 L 180 196 Q 178 226 160 226 Q 142 226 140 196 Z', relleno: 'tinta' },
      { d: 'M 148 220 Q 160 208 172 220 Q 160 227 148 220 Z', relleno: 'rojoClaro' },
    ],
    extrasCara: SIN, extrasCuerpo: [destello(256, 96, 16)], extrasEscena: SIN,
    postura: {}, parpadea: false,
  },
  // Arcos ^ más grandes, boca abierta grande, confeti de 8 puntos; sube 22 px.
  celebra: {
    ojos: [ojo('M 102 164 Q 122 128 142 164', 11), ojo('M 178 164 Q 198 128 218 164', 11)],
    boca: [
      { d: 'M 128 192 L 192 192 Q 190 234 160 234 Q 130 234 128 192 Z', relleno: 'tinta' },
      { d: 'M 144 226 Q 160 210 176 226 Q 160 235 144 226 Z', relleno: 'rojoClaro' },
    ],
    extrasCara: SIN, extrasCuerpo: SIN,
    extrasEscena: [
      { d: circulo(60, 78, 5), relleno: 'cian' },
      { d: circulo(96, 40, 5), relleno: 'rojoClaro' },
      { d: circulo(150, 22, 4), relleno: 'oro' },
      { d: circulo(212, 30, 5), relleno: 'cian' },
      { d: circulo(262, 58, 5), relleno: 'rojoClaro' },
      { d: circulo(284, 108, 5), relleno: 'oro' },
      { d: circulo(34, 128, 4), relleno: 'crema' },
      { d: circulo(238, 74, 4), relleno: 'crema' },
    ],
    postura: {}, parpadea: false,
  },
  // > y < (grosor 11), boca ondulada, gota de sudor; se aplasta e inclina 7°.
  ay: {
    ojos: [ojo('M 108 136 L 134 150 L 108 164', 11), ojo('M 212 136 L 186 150 L 212 164', 11)],
    boca: [trazoBoca('M 138 208 Q 146 196 154 207 Q 162 218 170 207 Q 178 196 184 208')],
    extrasCara: [gota(238, 116)], extrasCuerpo: SIN, extrasEscena: SIN,
    postura: { rot: 7, sx: 1.05, sy: 0.93 }, parpadea: false,
  },
  // Píldoras caídas hacia afuera, curva hacia abajo, lágrima; baja 8 px.
  triste: {
    ojos: [ojo('M 130 136 L 114 164', 26), ojo('M 190 136 L 206 164', 26)],
    boca: [trazoBoca('M 146 212 Q 160 198 174 212')],
    extrasCara: [gota(108, 192)], extrasCuerpo: SIN, extrasEscena: SIN,
    postura: { dy: 8 }, parpadea: true,
  },
  // Píldoras mirando arriba a la derecha, raya torcida, 3 burbujas; inclina −6°.
  pensando: {
    ojos: [ojo('M 124 156 L 132 128', 26), ojo('M 200 156 L 208 128', 26)],
    boca: [trazoBoca('M 148 208 L 172 200')],
    extrasCara: SIN, extrasCuerpo: SIN,
    extrasEscena: [
      { d: circulo(252, 74, 6), relleno: 'crema' },
      { d: circulo(270, 52, 9), relleno: 'crema' },
      { d: circulo(292, 26, 14), relleno: 'crema' },
    ],
    postura: { rot: -6 }, parpadea: false,
  },
  // Rendijas crema sobre un antifaz oscuro, sonrisa pícara; inclina 4°.
  ladron: {
    antifaz: rectRedondo(78, 124, 164, 52, 26),
    ojos: [ojo('M 100 156 L 142 146', 9, 'crema'), ojo('M 178 146 L 220 156', 9, 'crema')],
    boca: [trazoBoca('M 142 204 Q 164 220 184 200')],
    extrasCara: SIN, extrasCuerpo: SIN, extrasEscena: SIN,
    postura: { rot: 4 }, parpadea: false,
  },
  // Píldoras largas (grosor 30), «o» rellena, gota de sudor.
  sorpresa: {
    ojos: [ojo('M 122 126 L 122 174', 30), ojo('M 198 126 L 198 174', 30)],
    boca: [
      { d: 'M 160 190 Q 174 190 174 206 Q 174 224 160 224 Q 146 224 146 206 Q 146 190 160 190 Z', relleno: 'tinta' },
    ],
    extrasCara: [gota(244, 112)], extrasCuerpo: SIN, extrasEscena: SIN,
    postura: {}, parpadea: true,
  },
  // Arcos hacia abajo (cerrados), punto chico; baja 8 px.
  pausa: {
    ojos: [ojo('M 108 148 Q 122 166 136 148', 11), ojo('M 184 148 Q 198 166 212 148', 11)],
    boca: [trazoBoca('M 158 204 L 162 204', 10)],
    extrasCara: SIN, extrasCuerpo: SIN, extrasEscena: SIN,
    postura: { dy: 8 }, parpadea: false,
  },
};

/** CSS `transform` de una postura (se aplica con transición suave). */
export function transformDePostura(p: Postura): string {
  const partes = [`translateY(${p.dy ?? 0}px)`, `rotate(${p.rot ?? 0}deg)`, `scale(${p.sx ?? 1}, ${p.sy ?? 1})`];
  return partes.join(' ');
}
