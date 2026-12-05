import { inject, Injectable, InjectionToken } from '@angular/core';
import { PartidaNueva, RolPantalla } from './contratos';
import { SimuladorJuego } from './simulador/simulador';

export type ResultadoPin = 'ok' | 'incorrecto' | 'bloqueado' | 'error';

/** REST del servidor (docs/06-contratos.md, "Sesión"). */
export interface ApiJuego {
  entrar(rol: Exclude<RolPantalla, 'Tablero'>, pin: string): Promise<ResultadoPin>;
  salir(): Promise<void>;
  /** `GET /api/partida/actual`: null si no hay (404). */
  partidaActual(): Promise<string | null>;
  /** `POST /api/partidas` (solo staff). */
  crearPartida(nueva: PartidaNueva): Promise<string>;
}

export const API_JUEGO = new InjectionToken<ApiJuego>('ApiJuego');

export class ApiHttp implements ApiJuego {
  constructor(
    private readonly f: typeof fetch = (...a) => fetch(...a),
    /** Para medir el desfase de reloj con el header `Date`. */
    private readonly alHoraDelServidor: (fecha: string | null, enviadoMs: number, recibidoMs: number) => void = () => undefined,
  ) {}

  async entrar(rol: 'Staff' | 'Presentador', pin: string): Promise<ResultadoPin> {
    try {
      const r = await this.f('/api/sesion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ rol, pin }),
      });
      if (r.status === 204 || r.ok) return 'ok';
      if (r.status === 401) return 'incorrecto';
      if (r.status === 429) return 'bloqueado';
      return 'error';
    } catch {
      return 'error';
    }
  }

  async salir(): Promise<void> {
    await this.f('/api/sesion', { method: 'DELETE', credentials: 'same-origin' }).catch(() => undefined);
  }

  async partidaActual(): Promise<string | null> {
    const enviado = Date.now();
    const r = await this.f('/api/partida/actual', { credentials: 'same-origin', cache: 'no-store' });
    this.alHoraDelServidor(r.headers?.get('Date') ?? null, enviado, Date.now());
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`partida/actual ${r.status}`);
    return ((await r.json()) as { partidaId: string }).partidaId;
  }

  async crearPartida(nueva: PartidaNueva): Promise<string> {
    const r = await this.f('/api/partidas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(nueva),
    });
    if (!r.ok) throw new Error(`partidas ${r.status}`);
    return ((await r.json()) as { partidaId: string }).partidaId;
  }
}

/** PIN de las demos. Nunca es el del servidor real. */
export const PIN_DEMO = '1234';

export class ApiSimulada implements ApiJuego {
  constructor(private readonly simulador: SimuladorJuego) {}

  async entrar(_rol: 'Staff' | 'Presentador', pin: string): Promise<ResultadoPin> {
    return pin === PIN_DEMO ? 'ok' : 'incorrecto';
  }

  async salir(): Promise<void> {
    return;
  }

  async partidaActual(): Promise<string | null> {
    return this.simulador.partidaId;
  }

  async crearPartida(nueva: PartidaNueva): Promise<string> {
    return this.simulador.crearPartida(nueva);
  }
}

/** Recuerda en la pestaña qué roles ya pasaron el PIN (la cookie es HttpOnly y no se puede leer). */
@Injectable({ providedIn: 'root' })
export class Sesion {
  private readonly api = inject(API_JUEGO);
  private readonly clave = (rol: string) => `cc_sesion_${rol}`;

  tiene(rol: 'Staff' | 'Presentador'): boolean {
    return sessionStorage.getItem(this.clave(rol)) === '1';
  }

  async entrar(rol: 'Staff' | 'Presentador', pin: string): Promise<ResultadoPin> {
    const r = await this.api.entrar(rol, pin);
    if (r === 'ok') sessionStorage.setItem(this.clave(rol), '1');
    return r;
  }

  olvidar(rol: 'Staff' | 'Presentador') {
    sessionStorage.removeItem(this.clave(rol));
  }
}
