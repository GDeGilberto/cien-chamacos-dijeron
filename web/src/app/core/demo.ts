// Modo demostración (`?demo=1`): servidor simulado en el navegador.
// En producción este archivo se cambia por demo.prod.ts (angular.json, fileReplacements):
// el simulador no viaja en el bundle y `?demo=1` no hace nada.
import { ApiJuego } from './api-juego';
import { FuenteDeVistas } from './fuente-de-vistas';
import { ApiMusica } from './musica';
import { MusicaSimulada } from './simulador/musica-simulada';
import { ApiSimulada } from './simulador/api-simulada';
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
function simuladorDeLaPestana(): SimuladorJuego {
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

export function fuenteDemo(): FuenteDeVistas {
  return new FuenteSimulada(simuladorDeLaPestana());
}

export function apiDemo(): ApiJuego {
  return new ApiSimulada(simuladorDeLaPestana());
}

let musica: MusicaSimulada | null = null;

/** Catálogo de música de ejemplo; la primera descarga de "Nivel uno" y de "Ganar el premio" falla, para ver el error. */
export function musicaDemo(): ApiMusica {
  musica ??= new MusicaSimulada({ fallaLaPrimera: ['nivel-uno', 'ganar-el-premio'] });
  return musica;
}
