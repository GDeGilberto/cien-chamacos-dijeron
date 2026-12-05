import { Provider } from '@angular/core';
import { API_JUEGO, ApiHttp } from './api-juego';
import { ConexionJuego } from './conexion-juego';
import { apiDemo, esModoDemo, fuenteDemo } from './demo';
import { FUENTE_DE_VISTAS, FuenteDeVistas } from './fuente-de-vistas';
import { FuenteSignalR } from './fuente-signalr';

export { esModoDemo } from './demo';

function crearFuente(): FuenteDeVistas {
  return esModoDemo() ? fuenteDemo() : new FuenteSignalR();
}

/** Para `app.config.ts`. */
export const PROVEEDOR_API: Provider = {
  provide: API_JUEGO,
  useFactory: () => (esModoDemo() ? apiDemo() : new ApiHttp()),
};

/** Para cada pantalla: su propia conexión y su propio transporte. */
export const PROVEEDORES_CONEXION: Provider[] = [ConexionJuego, { provide: FUENTE_DE_VISTAS, useFactory: crearFuente }];
