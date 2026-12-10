import { Equipo } from './contratos';

/**
 * D-48: avatar y color que cada equipo elige al crear la partida. Los ids son los mismos que valida el servidor
 * (`src/Domain/Apariencia.cs`) y los de la hoja «Avatares» del Figma. El dibujo vive en `shared/ui/avatar`.
 */
export const AVATARES = ['chamaco', 'bolita', 'nube', 'estrella', 'gota', 'panal', 'pastilla', 'arbolito'] as const;
export type AvatarId = (typeof AVATARES)[number];

export const NOMBRES_AVATAR: Record<AvatarId, string> = {
  chamaco: 'Chamaco',
  bolita: 'Bolita',
  nube: 'Nube',
  estrella: 'Estrella',
  gota: 'Gota',
  panal: 'Panal',
  pastilla: 'Pastilla',
  arbolito: 'Arbolito',
};

/** Los 12 colores de la paleta (hoja «Avatares» del Figma). El oro es el predeterminado del equipo A. */
export const COLORES = [
  { id: 'oro', nombre: 'Oro', hex: '#FFC62B' },
  { id: 'naranja', nombre: 'Naranja', hex: '#FF8A1F' },
  { id: 'coral', nombre: 'Coral', hex: '#FF5A5F' },
  { id: 'rojo', nombre: 'Rojo', hex: '#E8283C' },
  { id: 'rosa', nombre: 'Rosa', hex: '#F23FA8' },
  { id: 'violeta', nombre: 'Violeta', hex: '#9A6BFF' },
  { id: 'azul', nombre: 'Azul', hex: '#2E7BFF' },
  { id: 'celeste', nombre: 'Celeste', hex: '#3DB4FF' },
  { id: 'cian', nombre: 'Cian', hex: '#14C8E6' },
  { id: 'menta', nombre: 'Menta', hex: '#1FD6A0' },
  { id: 'lima', nombre: 'Lima', hex: '#5FD35A' },
  { id: 'crema', nombre: 'Crema', hex: '#FFF0D0' },
] as const;
export type ColorId = (typeof COLORES)[number]['id'];

/** Lo que usa un equipo sin elección (igual que `Apariencia.AvatarPorDefecto/ColorPorDefecto` en el servidor). */
export const AVATAR_POR_DEFECTO: Record<Equipo, AvatarId> = { A: 'chamaco', B: 'bolita' };
export const COLOR_POR_DEFECTO: Record<Equipo, ColorId> = { A: 'oro', B: 'naranja' };

/** Hex del color por su id; un id desconocido cae al oro. */
export function hexDeColor(id: string): string {
  return (COLORES.find((c) => c.id === id) ?? COLORES[0]).hex;
}

export function esAvatar(id: string): id is AvatarId {
  return (AVATARES as readonly string[]).includes(id);
}
