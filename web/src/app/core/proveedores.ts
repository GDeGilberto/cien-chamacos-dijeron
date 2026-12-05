import { inject, Provider } from '@angular/core';
import { API_JUEGO, ApiHttp, ApiSimulada } from './api-juego';
import { ConexionJuego } from './conexion-juego';
import { FUENTE_DE_VISTAS, FuenteDeVistas } from './fuente-de-vistas';
import { FuenteSignalR } from './fuente-signalr';
import { RelojServidor } from './reloj-servidor';
import { ESCENAS, FuenteSimulada, PARTIDA_EJEMPLO, SimuladorJuego } from './simulador/simulador';

const CLAVE_DEMO = 'cc_demo';

/** `?demo=1` activa el simulador para toda la pestaña; `?demo=0` lo quita. */
export function esModoDemo(): boolean {
  const p = new URLSearchParams(globalThis.location?.search ?? '');
  if (p.get('demo') === '1') sessionStorage.setItem(CLAVE_DEMO, '1');
  if (p.get('demo') === '0') sessionStorage.removeItem(CLAVE_DEMO);
  return sessionStorage.getItem(CLAVE_DEMO) === '1';
}

let simulador: SimuladorJuego | null = null;

/** Un simulador por pestaña. `?escena=robo` (o cualquier clave de ESCENAS) arranca la partida de ejemplo ahí. */
export function simuladorDeLaPestana(): SimuladorJuego {
  if (simulador) return simulador;
  simulador = new SimuladorJuego({ latenciaMs: 250, sincronizar: true });
  const escena = new URLSearchParams(globalThis.location?.search ?? '').get('escena');
  if (escena && escena !== 'sin-partida') {
    if (!simulador.irAEscenaEspecial(escena)) {
      simulador.crearPartida(PARTIDA_EJEMPLO);
      simulador.irAEscena(ESCENAS[escena] ?? 0);
    }
  }
  return simulador;
}

function crearFuente(): FuenteDeVistas {
  return esModoDemo() ? new FuenteSimulada(simuladorDeLaPestana()) : new FuenteSignalR();
}

/** Para `app.config.ts`. */
export const PROVEEDOR_API: Provider = {
  provide: API_JUEGO,
  useFactory: () => {
    if (esModoDemo()) return new ApiSimulada(simuladorDeLaPestana());
    const reloj = inject(RelojServidor);
    return new ApiHttp(undefined, (fecha, enviado, recibido) => reloj.conHeaderDate(fecha, enviado, recibido));
  },
};

/** Para cada pantalla: su propia conexión y su propio transporte. */
export const PROVEEDORES_CONEXION: Provider[] = [ConexionJuego, { provide: FUENTE_DE_VISTAS, useFactory: crearFuente }];
