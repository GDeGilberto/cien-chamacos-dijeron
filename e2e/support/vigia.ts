import type { Page, WebSocket } from '@playwright/test';

/** Lo mínimo de las vistas del hub que usan las pruebas (el contrato completo está en web/src/app/core/contratos.ts). */
export interface Casilla {
  numero: number;
  revelada: boolean;
  texto: string | null;
  puntos: number | null;
}
export interface Comun {
  partidaId: string;
  fase: string;
  ronda: { numero: number; total: number; multiplicador: number } | null;
  a: { nombre: string; puntos: number; enControl: boolean; jugadorEnTurno: string | null };
  b: { nombre: string; puntos: number; enControl: boolean; jugadorEnTurno: string | null };
  banco: number;
  xs: number;
  reloj: { tipo: string; venceEpochMs: number | null; restanteMs: number | null; masTiempoUsado: boolean } | null;
  pausa: 'Operativa' | 'Sistema' | 'Recuperada' | null;
  ganador: 'A' | 'B' | null;
  primeroEnCara: 'A' | 'B' | null;
  turnoId: number;
  ciclo: number | null;
  modoManual: boolean;
  preguntaDesempate: number | null;
  ahoraEpochMs: number;
  /** R-CAC-13: muerte súbita de la ronda; null en cualquier otro momento. */
  muerteSubita: { habla: 'A' | 'B'; ciclo: number; deCiclos: number | null } | null;
  intentos: { equipo: string; jugador: string; noEsta: boolean; numero: number | null; texto: string | null; puntos: number | null }[];
}
export interface Vista {
  comun: Comun;
  /** Solo en la vista del staff, en FinRonda: a quién repartió el servidor el banco (R-BAN-02). */
  beneficiario?: 'A' | 'B' | null;
  /** Solo en la vista del staff, en FinRonda: números de las respuestas que faltaron y el tablero aún no muestra (D-38). */
  restantesPorMostrar?: number[];
  /** Solo en la vista del tablero: último fallo (D-39); `id` crece con cada fallo. */
  fallo?: { id: number; tipo: 'CaraACara' | 'Turno' | 'Robo'; equipo: 'A' | 'B' } | null;
  pregunta: { categoria: string; texto: string } | null;
  casillas: Casilla[];
  aviso?: string | null;
  comandosPermitidos?: string[];
  ultimaAccion?: string | null;
  guion?: string;
}
export interface Sobre {
  tipo: string;
  epoca: string;
  seq: number;
  payload: Vista;
}

/**
 * Escucha los mensajes SignalR de una página (WebSocket real, protocolo JSON) y recuerda la última vista.
 * Así las pruebas conocen el estado exacto que recibió esa pantalla sin depender de la forma del DOM.
 * En el tablero, además, revisa cada vista: ninguna casilla sin revelar puede traer texto ni puntos.
 */
export class Vigia {
  readonly vistas: Sobre[] = [];
  readonly avisos: { tipo: string; texto: string }[] = [];
  readonly fugas: string[] = [];
  readonly tramas: string[] = [];
  conexionesAbiertas = 0;
  conexionesVivas = 0;

  constructor(
    page: Page,
    readonly rol: 'Tablero' | 'Staff' | 'Presentador',
  ) {
    page.on('websocket', (ws) => this.observar(ws));
  }

  private observar(ws: WebSocket) {
    if (!ws.url().includes('/hub/juego')) return;
    this.conexionesAbiertas++;
    this.conexionesVivas++;
    ws.on('framereceived', (f) => this.recibir(typeof f.payload === 'string' ? f.payload : f.payload.toString('utf8')));
    ws.on('close', () => this.conexionesVivas--);
  }

  private recibir(texto: string) {
    for (const trozo of texto.split('\x1e')) {
      if (!trozo.trim()) continue;
      this.tramas.push(trozo);
      let m: { type?: number; target?: string; arguments?: unknown[]; result?: unknown };
      try {
        m = JSON.parse(trozo);
      } catch {
        continue;
      }
      if (m.type === 1 && m.target === 'Vista') this.vista(m.arguments?.[0] as Sobre);
      else if (m.type === 1 && m.target === 'Aviso') this.avisos.push(m.arguments?.[0] as { tipo: string; texto: string });
      else if (m.type === 3 && m.result && typeof m.result === 'object' && 'epoca' in m.result && 'payload' in m.result) {
        this.vista(m.result as Sobre);
      }
    }
  }

  private vista(sobre: Sobre) {
    this.vistas.push(sobre);
    if (this.rol === 'Tablero') this.revisarFuga(sobre);
  }

  /** ADR 0009: el tablero solo recibe texto de lo revelado (o de lo que "vale 0" cuando el staff lo muestra al cerrar la ronda). */
  private revisarFuga(sobre: Sobre) {
    const v = sobre.payload;
    for (const c of v.casillas) {
      if (c.revelada) continue;
      // Las restantes que el staff mostró en el fin de ronda llegan con 0 puntos y siguen así hasta abrir la ronda siguiente (R-BAN-03, D-38).
      const valeCero = ['FinRonda', 'Terminada', 'Abandonada'].includes(v.comun.fase) && c.puntos === 0;
      if ((c.texto !== null || c.puntos !== null) && !valeCero) {
        this.fugas.push(`seq ${sobre.seq}: casilla ${c.numero} sin revelar trae ${JSON.stringify(c)}`);
      }
    }
    for (const i of v.comun.intentos) {
      if (!i.noEsta && i.numero === null && (i.texto !== null || i.puntos !== null)) {
        this.fugas.push(`seq ${sobre.seq}: intento sin revelar trae texto ${JSON.stringify(i)}`);
      }
    }
  }

  get ultima(): Sobre | null {
    return this.vistas.at(-1) ?? null;
  }

  /** La última vista recibida (lanza si aún no llegó ninguna). */
  get estado(): Vista {
    const u = this.ultima;
    if (!u) throw new Error(`${this.rol}: todavía no llegó ninguna vista`);
    return u.payload;
  }

  get comun(): Comun | null {
    return this.ultima?.payload.comun ?? null;
  }
}
