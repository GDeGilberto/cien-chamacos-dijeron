import { Provider } from '@angular/core';
import { API_JUEGO, ApiHttp } from './api-juego';
import { ConexionJuego } from './conexion-juego';
import { apiDemo, esModoDemo, fuenteDemo, musicaDemo } from './demo';
import { FUENTE_DE_VISTAS, FuenteDeVistas } from './fuente-de-vistas';
import { FuenteSignalR } from './fuente-signalr';
import { API_MUSICA, MusicaHttp } from './musica';

export { esModoDemo } from './demo';

function crearFuente(): FuenteDeVistas {
  return esModoDemo() ? fuenteDemo() : new FuenteSignalR();
}

/** Para `app.config.ts`. */
export const PROVEEDOR_API: Provider = {
  provide: API_JUEGO,
  useFactory: () => (esModoDemo() ? apiDemo() : new ApiHttp()),
};

/** Para `app.config.ts`: el catálogo de música (en la demo, el simulado). */
export const PROVEEDOR_MUSICA: Provider = {
  provide: API_MUSICA,
  useFactory: () => (esModoDemo() ? musicaDemo() : new MusicaHttp()),
};

/** Para cada pantalla: su propia conexión y su propio transporte. */
export const PROVEEDORES_CONEXION: Provider[] = [ConexionJuego, { provide: FUENTE_DE_VISTAS, useFactory: crearFuente }];
