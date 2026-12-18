// Canciones de la partida (D-49, docs/06-contratos.md "Música"). El catálogo vive en el servidor; aquí solo se lista,
// se descarga a pedido (solo staff) y se borra. La vista previa y la reproducción usan <audio> directo.
import { InjectionToken } from '@angular/core';
import { PistaMusica } from './contratos';
import { ErrorApi } from './preguntas';

/** Pista incluida en el juego: siempre está en el servidor y se sirve como archivo estático. */
export const MUSICA_POR_DEFECTO = 'deck-the-halls-dizzy-crow';
export const RUTA_MUSICA_POR_DEFECTO = '/musica/deck-the-halls.opus';
/** Lo que dura la vista previa antes de cortarse sola. */
export const MS_VISTA_PREVIA = 25_000;

export interface ApiMusica {
  /** `GET /api/musica` (público): el catálogo con su estado de descarga. */
  listar(): Promise<PistaMusica[]>;
  /** `POST /api/musica/{id}/descargar` (staff). Lanza ErrorApi con el motivo en español. */
  descargar(id: string): Promise<PistaMusica>;
  /** `DELETE /api/musica/{id}` (staff). */
  borrar(id: string): Promise<void>;
}

export const API_MUSICA = new InjectionToken<ApiMusica>('ApiMusica', {
  providedIn: 'root',
  factory: () => new MusicaHttp(),
});

/** Dónde suena la canción en el tablero: la de por defecto es estática; las demás, descargadas en el servidor. */
export function urlDeArchivo(id: string): string {
  return id === MUSICA_POR_DEFECTO ? RUTA_MUSICA_POR_DEFECTO : `/api/musica/${encodeURIComponent(id)}/archivo`;
}

/** "3:05". */
export function duracionTexto(segundos: number): string {
  const s = Math.max(0, Math.round(segundos));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** "2,4 MB" (coma decimal, como se lee en español). */
export function tamanoTexto(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return `${(mb < 10 ? mb.toFixed(1) : String(Math.round(mb))).replace('.', ',')} MB`;
}

/** Temáticas presentes en el catálogo, en el orden en que aparecen. */
export function tematicasDe(pistas: PistaMusica[]): string[] {
  return [...new Set(pistas.map((p) => p.tematica))];
}

/** El orden que se muestra: la de por defecto primero, luego las descargadas y luego el resto, cada grupo por título. */
export function ordenarPistas(pistas: PistaMusica[]): PistaMusica[] {
  const peso = (p: PistaMusica) => (p.porDefecto ? 0 : p.descargada ? 1 : 2);
  return [...pistas].sort((a, b) => peso(a) - peso(b) || a.titulo.localeCompare(b.titulo, 'es'));
}

const SIN_RESPUESTA = 'Sin respuesta del servidor';

function mensajeDe(estado: number, motivo: string, accion: 'descargar' | 'borrar' | 'listar'): string {
  if (motivo) return motivo;
  if (estado === 0) return SIN_RESPUESTA;
  if (estado === 404) return 'La canción ya no está en el catálogo';
  if (estado === 409) return 'Esa canción ya se está descargando';
  if (estado === 401 || estado === 403) return 'Hace falta entrar como árbitro';
  if (estado === 502) return 'La fuente original no respondió';
  return accion === 'listar' ? 'No se pudo leer el catálogo' : 'Error del servidor';
}

export class MusicaHttp implements ApiMusica {
  constructor(private readonly f: typeof fetch = (...a) => fetch(...a)) {}

  async listar(): Promise<PistaMusica[]> {
    return (await this.pedir('/api/musica', 'listar', { cache: 'no-store' })).json() as Promise<PistaMusica[]>;
  }

  async descargar(id: string): Promise<PistaMusica> {
    return (await this.pedir(`/api/musica/${encodeURIComponent(id)}/descargar`, 'descargar', { method: 'POST' })).json() as Promise<PistaMusica>;
  }

  async borrar(id: string): Promise<void> {
    await this.pedir(`/api/musica/${encodeURIComponent(id)}`, 'borrar', { method: 'DELETE' });
  }

  private async pedir(url: string, accion: 'descargar' | 'borrar' | 'listar', init: RequestInit): Promise<Response> {
    let r: Response;
    try {
      r = await this.f(url, { credentials: 'same-origin', ...init });
    } catch {
      throw new ErrorApi(0, SIN_RESPUESTA);
    }
    if (r.ok) return r;
    let motivo = '';
    try {
      motivo = ((await r.json()) as { error?: string }).error ?? '';
    } catch {
      /* sin cuerpo */
    }
    throw new ErrorApi(r.status, mensajeDe(r.status, motivo, accion));
  }
}
