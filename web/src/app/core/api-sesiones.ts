import { InjectionToken } from '@angular/core';
import { esModoDemo } from './demo';
import { Fase } from './contratos';

/** Lo que cabe en una tarjeta: fase, ronda y marcador de la partida en curso de una sala (R-ADM-20). */
export interface ResumenDePartida {
  id: string;
  fase: Fase;
  ronda: { numero: number; total: number } | null;
  a: { nombre: string; puntos: number };
  b: { nombre: string; puntos: number };
}

export interface DuenoDeSala {
  nombre: string;
  correo: string;
}

/** Una sala en línea de `GET /api/admin/sesiones`. Nunca trae códigos ni PIN. */
export interface SalaEnLinea {
  id: string;
  nombre: string;
  dueno: DuenoDeSala | null;
  /** Es la sala de la cuenta que mira. */
  tuya: boolean;
  conectados: number;
  arbitro: boolean;
  presentador: boolean;
  pantalla: boolean;
  partida: ResumenDePartida | null;
  desde: string;
}

export type PapelConectado = 'arbitro' | 'presentador' | 'pantalla';

export interface ConexionDeSala {
  rol: PapelConectado;
  /** Nombre de la cuenta; null si entró con un código (invitado). */
  cuenta: string | null;
  desde: string;
}

/** `GET /api/admin/sesiones/{salaId}`. */
export interface DetalleDeSala {
  id: string;
  nombre: string;
  dueno: DuenoDeSala | null;
  tuya: boolean;
  creada: string;
  conexiones: ConexionDeSala[];
  espectadores: number;
  partidaActiva: string | null;
  partida: ResumenDePartida | null;
}

/** `ok`; `contrasena` (403 con `error: contrasena`); `noExiste` (404: la sala ya no está abierta); `sinPermiso` (401/403: ya no eres admin);
 * `sinPartida` (409); `invalido` (400); `error` (red o servidor). */
export type ResultadoDeSesion = 'ok' | 'contrasena' | 'noExiste' | 'sinPermiso' | 'sinPartida' | 'invalido' | 'error';

/** La sesión dejó de valer o la cuenta ya no es admin: hay que salir de estas pantallas. */
export class SinAccesoError extends Error {
  constructor() {
    super('Sin acceso');
    this.name = 'SinAccesoError';
  }
}

/** REST de las sesiones activas (docs/06-contratos.md, `/api/admin/sesiones`; Figma 22 · J7 a J9). */
export interface ApiSesiones {
  /** Salas en línea. Rechaza con `SinAccesoError` (401/403) o con un `Error` si falla la red. */
  listar(): Promise<SalaEnLinea[]>;
  /** Null si la sala ya no está abierta (404). Mismos rechazos que `listar`. */
  detalle(salaId: string): Promise<DetalleDeSala | null>;
  /** Cambia la cookie por una de esa sala (R-ADM-22); después se entra a `/staff` o `/presentador` y se toma el control. */
  tomar(salaId: string, rol: 'arbitro' | 'presentador'): Promise<ResultadoDeSesion>;
  cambiarCodigos(salaId: string, rol?: 'arbitro' | 'presentador'): Promise<ResultadoDeSesion>;
  desconectar(salaId: string, rol?: 'arbitro' | 'presentador'): Promise<ResultadoDeSesion>;
  /** Pide la contraseña actual de quien actúa (R-ADM-21). */
  terminarPartida(salaId: string, contrasena: string): Promise<ResultadoDeSesion>;
  cerrarSala(salaId: string, contrasena: string): Promise<ResultadoDeSesion>;
}

export const API_SESIONES = new InjectionToken<ApiSesiones>('ApiSesiones', {
  providedIn: 'root',
  factory: () => (esModoDemo() ? new ApiSesionesDemo() : new ApiSesionesHttp()),
});

export class ApiSesionesHttp implements ApiSesiones {
  constructor(private readonly f: typeof fetch = (...a) => fetch(...a)) {}

  async listar(): Promise<SalaEnLinea[]> {
    const r = await this.f('/api/admin/sesiones', { credentials: 'same-origin', cache: 'no-store' });
    if (r.status === 401 || r.status === 403) throw new SinAccesoError();
    if (!r.ok) throw new Error(`Error ${r.status}`);
    return ((await r.json()) as { salas: SalaEnLinea[] }).salas;
  }

  async detalle(salaId: string): Promise<DetalleDeSala | null> {
    const r = await this.f(`/api/admin/sesiones/${encodeURIComponent(salaId)}`, { credentials: 'same-origin', cache: 'no-store' });
    if (r.status === 401 || r.status === 403) throw new SinAccesoError();
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`Error ${r.status}`);
    return (await r.json()) as DetalleDeSala;
  }

  tomar(salaId: string, rol: 'arbitro' | 'presentador') {
    return this.enviar(salaId, `tomar?rol=${rol}`, {});
  }

  cambiarCodigos(salaId: string, rol?: 'arbitro' | 'presentador') {
    return this.enviar(salaId, 'cambiar-codigos', { rol });
  }

  desconectar(salaId: string, rol?: 'arbitro' | 'presentador') {
    return this.enviar(salaId, 'desconectar', { rol });
  }

  terminarPartida(salaId: string, contrasena: string) {
    return this.enviar(salaId, 'terminar-partida', { contrasena });
  }

  cerrarSala(salaId: string, contrasena: string) {
    return this.enviar(salaId, 'cerrar', { contrasena });
  }

  private async enviar(salaId: string, accion: string, cuerpo: object): Promise<ResultadoDeSesion> {
    try {
      const r = await this.f(`/api/admin/sesiones/${encodeURIComponent(salaId)}/${accion}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(cuerpo),
      });
      if (r.ok) return 'ok';
      if (r.status === 400) {
        // 400 con `error: contrasena` = la contraseña de confirmación está mal (R-ADM-11); cualquier otro 400 = petición inválida.
        const cuerpoError = (await r.json().catch(() => null)) as { error?: string } | null;
        return cuerpoError?.error === 'contrasena' ? 'contrasena' : 'invalido';
      }
      if (r.status === 401) return 'sinPermiso';
      if (r.status === 403) {
        // 403 con `error: contrasena` = la contraseña de confirmación está mal; cualquier otro 403 = ya no eres admin.
        const cuerpoError = (await r.json().catch(() => null)) as { error?: string } | null;
        return cuerpoError?.error === 'contrasena' ? 'contrasena' : 'sinPermiso';
      }
      if (r.status === 404) return 'noExiste';
      if (r.status === 409) return 'sinPartida';
      return 'error';
    } catch {
      return 'error';
    }
  }
}

/** Modo demostración (`?demo=1`): dos salas de ejemplo, sin servidor. Correos ficticios. */
class ApiSesionesDemo implements ApiSesiones {
  private readonly ahora = Date.now();
  private salas: DetalleDeSala[] = [
    {
      id: 'demo-ana',
      nombre: 'Juego de Ana',
      dueno: { nombre: 'Ana', correo: 'ana@correo.com' },
      tuya: false,
      creada: new Date(this.ahora - 40 * 60_000).toISOString(),
      conexiones: [
        { rol: 'arbitro', cuenta: 'Ana', desde: new Date(this.ahora - 12 * 60_000).toISOString() },
        { rol: 'presentador', cuenta: null, desde: new Date(this.ahora - 9 * 60_000).toISOString() },
        { rol: 'pantalla', cuenta: null, desde: new Date(this.ahora - 9 * 60_000).toISOString() },
      ],
      espectadores: 0,
      partidaActiva: 'p-demo',
      partida: { id: 'p-demo', fase: 'Control', ronda: { numero: 2, total: 4 }, a: { nombre: 'Los Tamaleros', puntos: 120 }, b: { nombre: 'Las Pozoleras', puntos: 85 } },
    },
    {
      id: 'demo-luis',
      nombre: 'Juego de Luis',
      dueno: { nombre: 'Luis', correo: 'luis@correo.com' },
      tuya: false,
      creada: new Date(this.ahora - 5 * 60_000).toISOString(),
      conexiones: [{ rol: 'arbitro', cuenta: 'Luis', desde: new Date(this.ahora - 5 * 60_000).toISOString() }],
      espectadores: 0,
      partidaActiva: null,
      partida: null,
    },
  ];

  async listar(): Promise<SalaEnLinea[]> {
    return this.salas.map((s) => ({
      id: s.id,
      nombre: s.nombre,
      dueno: s.dueno,
      tuya: s.tuya,
      conectados: s.conexiones.length,
      arbitro: s.conexiones.some((c) => c.rol === 'arbitro'),
      presentador: s.conexiones.some((c) => c.rol === 'presentador'),
      pantalla: s.conexiones.some((c) => c.rol === 'pantalla'),
      partida: s.partida,
      desde: s.conexiones[0]?.desde ?? s.creada,
    }));
  }

  async detalle(salaId: string) {
    return this.salas.find((s) => s.id === salaId) ?? null;
  }

  tomar = async () => 'error' as const;

  async cambiarCodigos(salaId: string): Promise<ResultadoDeSesion> {
    return this.salas.some((s) => s.id === salaId) ? 'ok' : 'noExiste';
  }

  async desconectar(salaId: string, rol?: 'arbitro' | 'presentador'): Promise<ResultadoDeSesion> {
    const sala = this.salas.find((s) => s.id === salaId);
    if (!sala) return 'noExiste';
    sala.conexiones = sala.conexiones.filter((c) => (rol ? c.rol !== rol : false));
    return 'ok';
  }

  async terminarPartida(salaId: string): Promise<ResultadoDeSesion> {
    const sala = this.salas.find((s) => s.id === salaId);
    if (!sala) return 'noExiste';
    if (!sala.partida) return 'sinPartida';
    sala.partida = null;
    sala.partidaActiva = null;
    return 'ok';
  }

  async cerrarSala(salaId: string): Promise<ResultadoDeSesion> {
    const antes = this.salas.length;
    this.salas = this.salas.filter((s) => s.id !== salaId);
    return this.salas.length < antes ? 'ok' : 'noExiste';
  }
}

/** R-ADM-22: ¿el admin que mira está jugando en su propia sala (con alguien conectado), distinta de la que va a tomar? Sirve para el aviso
 * «Estás jugando en tu sala…» de la confirmación. */
export function jugandoEnSuSala(salas: readonly SalaEnLinea[], objetivoId: string): boolean {
  return salas.some((s) => s.tuya && s.id !== objetivoId && (s.arbitro || s.presentador));
}
