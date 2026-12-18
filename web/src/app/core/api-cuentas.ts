import { Injectable, InjectionToken } from '@angular/core';
import { esModoDemo } from './demo';

/** Qué formas de entrar ofrece este servidor (`GET /api/cuentas/proveedores`). */
export interface Proveedores {
  correo: boolean;
  google: boolean;
}

/** `ok` = hecho; `incorrecto` = 401 (correo o contraseña mal, código incorrecto o vencido); `invalido` = 400; `bloqueado` = 429. */
export type ResultadoCuenta = 'ok' | 'incorrecto' | 'invalido' | 'bloqueado' | 'error';

/** REST de las cuentas con correo (docs/06-contratos.md, `/api/cuentas`; Figma 17 · A2, F1, F2, G1 a G3). */
export interface ApiCuentas {
  proveedores(): Promise<Proveedores>;
  /** `POST /api/cuentas`: 202 aunque el correo ya tenga cuenta (no se dice cuál es el caso). */
  registrar(nombre: string, correo: string, contrasena: string, terminos: string): Promise<ResultadoCuenta>;
  /** `POST /api/cuentas/reenviar`. */
  reenviar(correo: string): Promise<ResultadoCuenta>;
  /** `POST /api/cuentas/confirmar`: con `ok` el navegador ya tiene la sesión de la cuenta. */
  confirmar(correo: string, codigo: string): Promise<ResultadoCuenta>;
  /** `POST /api/cuentas/entrar`: con `ok` el navegador ya tiene la sesión de la cuenta. */
  entrar(correo: string, contrasena: string): Promise<ResultadoCuenta>;
  /** `POST /api/cuentas/olvide`: manda el código para elegir otra contraseña. */
  olvide(correo: string): Promise<ResultadoCuenta>;
  /** `POST /api/cuentas/sala/entrar`: abre la sala de la cuenta y entra a ella como árbitro (la cookie pasa a ser de árbitro). */
  entrarASala(): Promise<ResultadoCuenta>;
  /** `POST /api/cuentas/restablecer`: la contraseña nueva; no abre sesión, para eso está `entrar`. */
  restablecer(correo: string, codigo: string, contrasena: string): Promise<ResultadoCuenta>;
}

export const API_CUENTAS = new InjectionToken<ApiCuentas>('ApiCuentas', {
  providedIn: 'root',
  factory: () => (esModoDemo() ? new ApiCuentasSinCuentas() : new ApiCuentasHttp()),
});

export class ApiCuentasHttp implements ApiCuentas {
  constructor(private readonly f: typeof fetch = (...a) => fetch(...a)) {}

  async proveedores(): Promise<Proveedores> {
    try {
      const r = await this.f('/api/cuentas/proveedores', { credentials: 'same-origin' });
      if (!r.ok) return { correo: false, google: false };
      const p = (await r.json()) as Partial<Proveedores>;
      return { correo: p.correo === true, google: p.google === true };
    } catch {
      return { correo: false, google: false };
    }
  }

  registrar(nombre: string, correo: string, contrasena: string, terminos: string) {
    return this.enviar('/api/cuentas', { nombre, correo, contrasena, terminos });
  }

  reenviar(correo: string) {
    return this.enviar('/api/cuentas/reenviar', { correo });
  }

  confirmar(correo: string, codigo: string) {
    return this.enviar('/api/cuentas/confirmar', { correo, codigo });
  }

  entrar(correo: string, contrasena: string) {
    return this.enviar('/api/cuentas/entrar', { correo, contrasena });
  }

  olvide(correo: string) {
    return this.enviar('/api/cuentas/olvide', { correo });
  }

  restablecer(correo: string, codigo: string, contrasena: string) {
    return this.enviar('/api/cuentas/restablecer', { correo, codigo, contrasena });
  }

  entrarASala() {
    return this.enviar('/api/cuentas/sala/entrar', {});
  }

  private async enviar(ruta: string, cuerpo: object): Promise<ResultadoCuenta> {
    try {
      const r = await this.f(ruta, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(cuerpo),
      });
      if (r.ok) return 'ok';
      if (r.status === 400) return 'invalido';
      if (r.status === 401) return 'incorrecto';
      if (r.status === 429) return 'bloqueado';
      return 'error';
    } catch {
      return 'error';
    }
  }
}

/** Modo demostración: no hay servidor, así que no se ofrecen cuentas y «Organizar un juego» sigue yendo al PIN. */
class ApiCuentasSinCuentas implements ApiCuentas {
  proveedores = async () => ({ correo: false, google: false });
  registrar = async () => 'error' as const;
  reenviar = async () => 'error' as const;
  confirmar = async () => 'error' as const;
  entrar = async () => 'error' as const;
  olvide = async () => 'error' as const;
  restablecer = async () => 'error' as const;
  entrarASala = async () => 'error' as const;
}

/** Lo que una pantalla del flujo le deja a la siguiente (el correo con el que se está trabajando). */
@Injectable({ providedIn: 'root' })
export class FlujoDeCuenta {
  correo = '';
}
