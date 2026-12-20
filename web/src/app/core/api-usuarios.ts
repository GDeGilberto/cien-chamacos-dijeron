import { InjectionToken } from '@angular/core';
import { esModoDemo } from './demo';

export type RolAsignable = 'ninguno' | 'admin';

/** Una fila de `GET /api/admin/usuarios` (R-ADM-10). */
export interface UsuarioAdmin {
  id: string;
  nombre: string;
  correo: string;
  rol: 'ninguno' | 'admin' | 'superadmin';
  esYo: boolean;
  partidaEnCurso: boolean;
}

export interface PaginaDeUsuarios {
  usuarios: UsuarioAdmin[];
  total: number;
  pagina: number;
}

/**
 * Qué contestó el servidor a una acción sobre cuentas: `contrasena` = la contraseña de quien actúa no es (400); `invalido` = datos que no sirven (400);
 * `codigo` = código del correo incorrecto o vencido (400); `enUso` = el correo ya tiene cuenta (409, solo lo ve un admin); `superadmin` = nadie administra
 * al superadmin (403); `propia` = para eso está «Mi cuenta» (409); `bloqueado` = 429; `sinPermiso` = sin sesión o sin rol (401/403); `noExiste` = 404.
 */
export type ResultadoAdmin =
  | 'ok'
  | 'contrasena'
  | 'invalido'
  | 'codigo'
  | 'enUso'
  | 'superadmin'
  | 'propia'
  | 'bloqueado'
  | 'sinPermiso'
  | 'noExiste'
  | 'error';

/** Quién es el objetivo: el id de otra cuenta (pantalla Usuarios) o `null` = la propia (Mi cuenta). */
export type Objetivo = string | null;

/** REST de la administración de usuarios y de «Mi cuenta» (docs/06-contratos.md, R-ADM-10 a R-ADM-13). */
export interface ApiUsuarios {
  /** `GET /api/admin/usuarios`; null si no se pudo leer. */
  listar(buscar: string, pagina: number): Promise<PaginaDeUsuarios | 'sinPermiso' | null>;
  /** `PATCH /api/admin/usuarios/{id}` o, con `null`, `PATCH /api/cuentas/yo`. */
  cambiarNombre(objetivo: Objetivo, nombre: string): Promise<ResultadoAdmin>;
  /** `PUT /api/admin/usuarios/{id}/rol`. */
  ponerRol(id: string, rol: RolAsignable, contrasenaActual: string): Promise<ResultadoAdmin>;
  /** `DELETE /api/admin/usuarios/{id}` o, con `null`, `DELETE /api/cuentas/yo` (eliminar la cuenta propia, R-ADM-28). */
  eliminar(objetivo: Objetivo, contrasenaActual: string): Promise<ResultadoAdmin>;
  /** `POST …/correo`: manda el código de 6 números al correo nuevo. */
  pedirCorreo(objetivo: Objetivo, contrasenaActual: string, correoNuevo: string): Promise<ResultadoAdmin>;
  /** `POST …/correo/confirmar`. */
  confirmarCorreo(objetivo: Objetivo, contrasenaActual: string, codigo: string): Promise<ResultadoAdmin>;
  /** `POST /api/cuentas/yo/contrasena`. */
  cambiarContrasena(contrasenaActual: string, nueva: string): Promise<ResultadoAdmin>;
}

export const API_USUARIOS = new InjectionToken<ApiUsuarios>('ApiUsuarios', {
  providedIn: 'root',
  factory: () => (esModoDemo() ? new ApiUsuariosSinServidor() : new ApiUsuariosHttp()),
});

export class ApiUsuariosHttp implements ApiUsuarios {
  constructor(private readonly f: typeof fetch = (...a) => fetch(...a)) {}

  async listar(buscar: string, pagina: number): Promise<PaginaDeUsuarios | 'sinPermiso' | null> {
    try {
      const q = new URLSearchParams({ pagina: String(pagina) });
      if (buscar.trim()) q.set('buscar', buscar.trim());
      const r = await this.f(`/api/admin/usuarios?${q}`, { credentials: 'same-origin' });
      if (r.status === 401 || r.status === 403) return 'sinPermiso';
      if (!r.ok) return null;
      const d = (await r.json()) as Partial<PaginaDeUsuarios>;
      return { usuarios: d.usuarios ?? [], total: d.total ?? 0, pagina: d.pagina ?? pagina };
    } catch {
      return null;
    }
  }

  cambiarNombre(objetivo: Objetivo, nombre: string) {
    return this.enviar('PATCH', objetivo === null ? '/api/cuentas/yo' : `/api/admin/usuarios/${encodeURIComponent(objetivo)}`, { nombre });
  }

  ponerRol(id: string, rol: RolAsignable, contrasenaActual: string) {
    return this.enviar('PUT', `/api/admin/usuarios/${encodeURIComponent(id)}/rol`, { rol, contrasenaActual });
  }

  eliminar(objetivo: Objetivo, contrasenaActual: string) {
    return this.enviar('DELETE', this.base(objetivo), { contrasenaActual });
  }

  pedirCorreo(objetivo: Objetivo, contrasenaActual: string, correoNuevo: string) {
    return this.enviar('POST', `${this.base(objetivo)}/correo`, { contrasenaActual, correoNuevo });
  }

  confirmarCorreo(objetivo: Objetivo, contrasenaActual: string, codigo: string) {
    return this.enviar('POST', `${this.base(objetivo)}/correo/confirmar`, { contrasenaActual, codigo });
  }

  cambiarContrasena(contrasenaActual: string, nueva: string) {
    return this.enviar('POST', '/api/cuentas/yo/contrasena', { contrasenaActual, nueva });
  }

  private base(objetivo: Objetivo) {
    return objetivo === null ? '/api/cuentas/yo' : `/api/admin/usuarios/${encodeURIComponent(objetivo)}`;
  }

  private async enviar(metodo: string, ruta: string, cuerpo: object): Promise<ResultadoAdmin> {
    try {
      const r = await this.f(ruta, {
        method: metodo,
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(cuerpo),
      });
      if (r.ok) return 'ok';
      const error = ((await r.json().catch(() => ({}))) as { error?: string }).error;
      switch (r.status) {
        case 400:
          return error === 'contrasena' ? 'contrasena' : error === 'codigo' ? 'codigo' : 'invalido';
        case 401:
          return 'sinPermiso';
        case 403:
          return error === 'superadmin' ? 'superadmin' : 'sinPermiso';
        case 404:
          return 'noExiste';
        case 409:
          return error === 'propia' ? 'propia' : 'enUso';
        case 429:
          return 'bloqueado';
        default:
          return 'error';
      }
    } catch {
      return 'error';
    }
  }
}

/** Modo demostración: no hay servidor ni cuentas. */
class ApiUsuariosSinServidor implements ApiUsuarios {
  listar = async () => null;
  cambiarNombre = async () => 'error' as const;
  ponerRol = async () => 'error' as const;
  eliminar = async () => 'error' as const;
  pedirCorreo = async () => 'error' as const;
  confirmarCorreo = async () => 'error' as const;
  cambiarContrasena = async () => 'error' as const;
}
