import { inject, Injectable, InjectionToken } from '@angular/core';
import { API_CUENTAS, ResultadoCuenta } from './api-cuentas';
import { PartidaNueva, RolPantalla } from './contratos';
import { CambioPregunta, ErrorApi, ListaPreguntas, ModoImportacion, PreguntaEditada, ResultadoImportacion, ResultadoOrden } from './preguntas';

/** Marca de este aparato: entró a su propia sala con su cuenta (se guarda en sessionStorage, como las demás). */
const CLAVE_DUENO = 'cc_sesion_dueno';

export type ResultadoPin = 'ok' | 'incorrecto' | 'bloqueado' | 'error';
/** Entrar con un código de sala: si sale bien, el rol que abre ese código. */
export type ResultadoCodigo = { rol: 'Staff' | 'Presentador' } | Exclude<ResultadoPin, 'ok'>;

export interface VinculoNuevo {
  numero: string;
  secreto: string;
  venceEnSegundos: number;
}
export interface EstadoDeVinculo {
  vinculada: boolean;
  arbitro: boolean;
  /** El servidor deja abrir el tablero sin vincular (la posada). Si no viene, se asume que sí. */
  tableroLibre?: boolean;
}

export type ResultadoCanje = 'pendiente' | 'listo' | 'vencido';
export type ResultadoVinculo = 'ok' | 'noExiste' | 'sinPermiso' | 'bloqueado' | 'error';

export interface Invitaciones {
  arbitro: string;
  presentador: string;
}

/** REST del servidor (docs/06-contratos.md, "Sesión"). */
export interface ApiJuego {
  entrar(rol: Exclude<RolPantalla, 'Tablero'>, pin: string): Promise<ResultadoPin>;
  /** `POST /api/sesion/codigo` (ADR 0018). */
  entrarConCodigo(codigo: string): Promise<ResultadoCodigo>;
  salir(): Promise<void>;
  /** `POST /api/vinculos`: la pantalla grande pide su número (R-SAL-10). */
  pedirVinculo(): Promise<VinculoNuevo>;
  /** `POST /api/vinculos/canjear`: con 'listo' el navegador ya tiene la cookie de tablero. */
  canjearVinculo(secreto: string): Promise<ResultadoCanje>;
  /** `POST /api/vinculos/confirmar` (árbitro). */
  confirmarVinculo(numero: string): Promise<ResultadoVinculo>;
  /** `GET /api/vinculos/estado` (R-SAL-12): la tele pregunta si sigue vinculada y si hay árbitro. */
  estadoDeVinculo(partidaId: string | null): Promise<EstadoDeVinculo>;
  /** `POST /api/invitaciones` (solo el árbitro con PIN): los códigos para invitar. */
  invitaciones(): Promise<Invitaciones>;
  /** `POST /api/invitaciones/cambiar` (R-SAL-03): otro código para ese rol; el anterior y sus conexiones dejan de valer. */
  cambiarCodigo(rol: 'arbitro' | 'presentador'): Promise<Invitaciones>;
  /** `GET /api/partida/actual`: null si no hay (404). */
  partidaActual(): Promise<string | null>;
  /** `POST /api/partidas` (solo staff). */
  crearPartida(nueva: PartidaNueva): Promise<string>;
  /** GET /api/preguntas (solo staff, D-40). */
  preguntas(): Promise<ListaPreguntas>;
  /** POST /api/preguntas (sin id) o PUT /api/preguntas/{id}. Lanza ErrorApi con el motivo si el servidor la rechaza. */
  guardarPregunta(id: string | null, pregunta: PreguntaEditada): Promise<CambioPregunta>;
  /** DELETE /api/preguntas/{id}. */
  eliminarPregunta(id: string): Promise<CambioPregunta>;
  /** POST /api/preguntas/importar. Con plicar en false solo calcula la vista previa. */
  importarPreguntas(csv: string, modo: ModoImportacion, aplicar: boolean): Promise<ResultadoImportacion>;
  /** GET /api/preguntas/exportar: el CSV como texto. */
  exportarPreguntas(): Promise<string>;
  /** PUT /api/preguntas/orden (D-42): todos los ids en el orden nuevo. 400 si no son lista válida; 409 si el banco cambió. */
  ordenarPreguntas(ids: string[]): Promise<ResultadoOrden>;
  /** POST /api/preguntas/revolver (D-42): baraja todo el banco al azar. */
  revolverPreguntas(): Promise<ResultadoOrden>;
}

export const API_JUEGO = new InjectionToken<ApiJuego>('ApiJuego');

export class ApiHttp implements ApiJuego {
  constructor(private readonly f: typeof fetch = (...a) => fetch(...a)) {}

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

  async entrarConCodigo(codigo: string): Promise<ResultadoCodigo> {
    try {
      const r = await this.f('/api/sesion/codigo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ codigo }),
      });
      if (r.ok) return { rol: ((await r.json()) as { rol: 'Staff' | 'Presentador' }).rol };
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

  async pedirVinculo(): Promise<VinculoNuevo> {
    return (await (await this.pedir('/api/vinculos', { method: 'POST' })).json()) as VinculoNuevo;
  }

  async canjearVinculo(secreto: string): Promise<ResultadoCanje> {
    const r = await this.enviarJson('/api/vinculos/canjear', { secreto });
    if (r.status === 202) return 'pendiente';
    if (r.status === 410) return 'vencido';
    if (r.ok) return 'listo';
    throw new ErrorApi(r.status, '');
  }

  async estadoDeVinculo(partidaId: string | null): Promise<EstadoDeVinculo> {
    const consulta = partidaId ? `?partida=${encodeURIComponent(partidaId)}` : '';
    return (await (await this.pedir(`/api/vinculos/estado${consulta}`)).json()) as EstadoDeVinculo;
  }

  async confirmarVinculo(numero: string): Promise<ResultadoVinculo> {
    try {
      const r = await this.enviarJson('/api/vinculos/confirmar', { numero });
      if (r.ok) return 'ok';
      if (r.status === 404) return 'noExiste';
      if (r.status === 401 || r.status === 403) return 'sinPermiso';
      return r.status === 429 ? 'bloqueado' : 'error';
    } catch {
      return 'error';
    }
  }

  private enviarJson(url: string, cuerpo: unknown): Promise<Response> {
    return this.f(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(cuerpo) });
  }

  /** Quien entró a su sala con su cuenta pide los códigos de su sala; con el PIN, los de la casa. */
  async invitaciones(): Promise<Invitaciones> {
    const ruta = sessionStorage.getItem(CLAVE_DUENO) === '1' ? '/api/cuentas/sala' : '/api/invitaciones';
    return (await (await this.pedir(ruta, { method: 'POST' })).json()) as Invitaciones;
  }

  async cambiarCodigo(rol: 'arbitro' | 'presentador'): Promise<Invitaciones> {
    const ruta = sessionStorage.getItem(CLAVE_DUENO) === '1' ? '/api/cuentas/sala/cambiar' : '/api/invitaciones/cambiar';
    return (await (await this.enviarJson(ruta, { rol })).json()) as Invitaciones;
  }

  async partidaActual(): Promise<string | null> {
    const r = await this.f('/api/partida/actual', { credentials: 'same-origin', cache: 'no-store' });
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

  async preguntas(): Promise<ListaPreguntas> {
    return (await this.pedir('/api/preguntas', { cache: 'no-store' })).json() as Promise<ListaPreguntas>;
  }

  async guardarPregunta(id: string | null, pregunta: PreguntaEditada): Promise<CambioPregunta> {
    const r = await this.pedir(id === null ? '/api/preguntas' : `/api/preguntas/${encodeURIComponent(id)}`, {
      method: id === null ? 'POST' : 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(pregunta),
    });
    return (await r.json()) as CambioPregunta;
  }

  async eliminarPregunta(id: string): Promise<CambioPregunta> {
    return (await (await this.pedir(`/api/preguntas/${encodeURIComponent(id)}`, { method: 'DELETE' })).json()) as CambioPregunta;
  }

  async importarPreguntas(csv: string, modo: ModoImportacion, aplicar: boolean): Promise<ResultadoImportacion> {
    const r = await this.pedir(`/api/preguntas/importar?modo=${modo}&aplicar=${aplicar}`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/csv; charset=utf-8' },
      body: csv,
    });
    return (await r.json()) as ResultadoImportacion;
  }

  async exportarPreguntas(): Promise<string> {
    return (await this.pedir('/api/preguntas/exportar', { cache: 'no-store' })).text();
  }

  async ordenarPreguntas(ids: string[]): Promise<ResultadoOrden> {
    const r = await this.pedir('/api/preguntas/orden', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    });
    return (await r.json()) as ResultadoOrden;
  }

  async revolverPreguntas(): Promise<ResultadoOrden> {
    return (await (await this.pedir('/api/preguntas/revolver', { method: 'POST' })).json()) as ResultadoOrden;
  }

  /** Pide algo al servidor con la cookie del staff y lanza ErrorApi (con el motivo, si lo hay) si no sale bien. */
  private async pedir(url: string, init: RequestInit = {}): Promise<Response> {
    let r: Response;
    try {
      r = await this.f(url, { credentials: 'same-origin', ...init });
    } catch {
      throw new ErrorApi(0, 'Sin respuesta del servidor');
    }
    if (r.ok) return r;
    throw new ErrorApi(r.status, await motivoDe(r));
  }
}

/** El motivo que manda el servidor: { error } o los errores de validación (ProblemDetails). */
async function motivoDe(r: Response): Promise<string> {
  try {
    const c = (await r.json()) as { error?: string; errors?: Record<string, string[]> };
    return c.error ?? Object.values(c.errors ?? {}).flat().join('. ');
  } catch {
    return '';
  }
}

/** Recuerda en la pestaña qué roles ya pasaron el PIN (la cookie es HttpOnly y no se puede leer). */
@Injectable({ providedIn: 'root' })
export class Sesion {
  private readonly api = inject(API_JUEGO);
  private readonly cuentas = inject(API_CUENTAS);
  private readonly clave = (rol: string) => `cc_sesion_${rol}`;

  /** La sesión salió de un código: no puede invitar ni editar las preguntas (R-SAL-07). */
  deSala(): boolean {
    return sessionStorage.getItem('cc_sesion_sala') === '1';
  }

  /** Entró a su propia sala con su cuenta (ADR 0018): puede invitar, pero no edita las preguntas del servidor. */
  dueno(): boolean {
    return sessionStorage.getItem(CLAVE_DUENO) === '1';
  }

  /** Las preguntas son del servidor: solo con el PIN (no con un código de sala ni con una cuenta). */
  puedeVerPreguntas(): boolean {
    return !this.deSala() && !this.dueno();
  }

  /** Abre la sala de la cuenta y deja este aparato como árbitro de ella. */
  async entrarComoDueno(): Promise<ResultadoCuenta> {
    const r = await this.cuentas.entrarASala();
    if (r === 'ok') {
      this.olvidarTodo();
      sessionStorage.setItem(CLAVE_DUENO, '1');
      sessionStorage.setItem(this.clave('Staff'), '1');
    }
    return r;
  }

  tiene(rol: 'Staff' | 'Presentador'): boolean {
    return sessionStorage.getItem(this.clave(rol)) === '1';
  }

  async entrar(rol: 'Staff' | 'Presentador', pin: string): Promise<ResultadoPin> {
    const r = await this.api.entrar(rol, pin);
    if (r === 'ok') {
      sessionStorage.removeItem('cc_sesion_sala');
      sessionStorage.removeItem(CLAVE_DUENO);
      sessionStorage.setItem(this.clave(rol), '1');
    }
    return r;
  }

  async entrarConCodigo(codigo: string): Promise<ResultadoCodigo> {
    const r = await this.api.entrarConCodigo(codigo);
    if (typeof r === 'object') {
      // El servidor tiene una sola cookie: la sesión nueva reemplaza a la de cualquier otro rol.
      this.olvidar('Staff');
      this.olvidar('Presentador');
      sessionStorage.removeItem(CLAVE_DUENO);
      sessionStorage.setItem(this.clave(r.rol), '1');
      sessionStorage.setItem('cc_sesion_sala', '1');
    }
    return r;
  }

  /** Cierra la sesión de este aparato; la partida sigue (R-SAL-09). */
  async salir(): Promise<void> {
    await this.api.salir();
    this.olvidarTodo();
  }

  /** Este celular ya conectó una pantalla: sirve mientras no haya partida que diga si sigue ahí (R-SAL-11). */
  conectoPantalla(): boolean {
    return sessionStorage.getItem('cc_sesion_pantalla') === '1';
  }

  recordarPantalla() {
    sessionStorage.setItem('cc_sesion_pantalla', '1');
  }

  /** Esta pestaña es una pantalla vinculada: si deja de estarlo, vuelve a pedir número (R-SAL-12). */
  esPantalla(): boolean {
    return sessionStorage.getItem('cc_tablero') === '1';
  }

  recordarQueEsPantalla() {
    sessionStorage.setItem('cc_tablero', '1');
  }

  olvidarTodo() {
    sessionStorage.removeItem('cc_tablero');
    this.olvidar('Staff');
    this.olvidar('Presentador');
    sessionStorage.removeItem('cc_sesion_sala');
    sessionStorage.removeItem(CLAVE_DUENO);
    sessionStorage.removeItem('cc_sesion_pantalla');
  }

  olvidar(rol: 'Staff' | 'Presentador') {
    sessionStorage.removeItem(this.clave(rol));
  }
}
