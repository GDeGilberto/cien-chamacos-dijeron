import { Injectable, signal } from '@angular/core';

/**
 * Hora del servidor vista desde este dispositivo. Los relojes del juego vencen en `venceEpochMs` del servidor;
 * si el reloj del celular está adelantado o atrasado, la cuenta regresiva se vería mal. Guardamos el desfase:
 * - preferido: `comun.ahoraEpochMs` de cada vista (cuando el servidor lo mande);
 * - mientras tanto: el header `Date` de `GET /api/partida/actual` (resolución de 1 s).
 */
@Injectable({ providedIn: 'root' })
export class RelojServidor {
  /** Lo que hay que sumarle a `Date.now()` para tener la hora del servidor. */
  readonly desfaseMs = signal(0);
  private desdeVista = false;

  ahora(): number {
    return Date.now() + this.desfaseMs();
  }

  /** `ahoraEpochMs` que trae la vista: mide al recibirla. */
  conVista(ahoraServidorMs: number, recibidoMs = Date.now()) {
    this.desdeVista = true;
    this.desfaseMs.set(ahoraServidorMs - recibidoMs);
  }

  /** Header `Date` de una respuesta HTTP. Se ignora si ya hay medidas de las vistas (son más precisas). */
  conHeaderDate(fecha: string | null, enviadoMs: number, recibidoMs: number) {
    if (this.desdeVista || !fecha) return;
    const servidor = Date.parse(fecha);
    if (Number.isNaN(servidor)) return;
    // El header trunca al segundo: se suma medio segundo y se compara con el punto medio del viaje.
    const desfase = servidor + 500 - (enviadoMs + recibidoMs) / 2;
    // Menos de 1 s es ruido del redondeo del header.
    this.desfaseMs.set(Math.abs(desfase) < 1000 ? 0 : Math.round(desfase));
  }
}
