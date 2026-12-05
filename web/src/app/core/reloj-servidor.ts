import { Injectable, signal } from '@angular/core';

/**
 * Hora del servidor vista desde este dispositivo. Los relojes del juego vencen en `venceEpochMs` del servidor;
 * si el reloj del celular está adelantado o atrasado, la cuenta regresiva se vería mal. Guardamos el desfase
 * con `comun.ahoraEpochMs` de cada vista (la hora del servidor al proyectarla).
 */
@Injectable({ providedIn: 'root' })
export class RelojServidor {
  /** Lo que hay que sumarle a `Date.now()` para tener la hora del servidor. */
  readonly desfaseMs = signal(0);

  ahora(): number {
    return Date.now() + this.desfaseMs();
  }

  /** `ahoraEpochMs` que trae la vista: mide al recibirla. */
  conVista(ahoraServidorMs: number, recibidoMs = Date.now()) {
    this.desfaseMs.set(ahoraServidorMs - recibidoMs);
  }
}
