// Producción: sin modo demostración (ver demo.ts). Mismas firmas, sin el simulador.
import { ApiJuego } from './api-juego';
import { FuenteDeVistas } from './fuente-de-vistas';
import { ApiMusica } from './musica';

export function esModoDemo(): boolean {
  return false;
}

export function fuenteDemo(): FuenteDeVistas {
  throw new Error('Sin modo demostración en producción');
}

export function apiDemo(): ApiJuego {
  throw new Error('Sin modo demostración en producción');
}

export function musicaDemo(): ApiMusica {
  throw new Error('Sin modo demostración en producción');
}
