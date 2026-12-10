import { PistaMusica } from '../contratos';
import { ApiMusica, MUSICA_POR_DEFECTO } from '../musica';
import { ErrorApi } from '../preguntas';

const MB = 1024 * 1024;

function pista(p: Partial<PistaMusica> & Pick<PistaMusica, 'id' | 'titulo' | 'autor' | 'tematica' | 'duracionSegundos' | 'bytes'>): PistaMusica {
  return {
    licencia: 'CC BY 4.0',
    urlLicencia: 'https://creativecommons.org/licenses/by/4.0/',
    requiereAtribucion: true,
    atribucion: `"${p.titulo}" de ${p.autor}, con licencia CC BY 4.0.`,
    fuente: 'https://incompetech.com/music/royalty-free/',
    url: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/ejemplo.mp3',
    vozNoVerificada: false,
    descripcion: '',
    porDefecto: false,
    descargada: false,
    ...p,
  };
}

/** Catálogo de ejemplo (ficticio en sus tamaños y enlaces) con pistas en cada estado. Imita GET /api/musica. */
export function catalogoDeEjemplo(): PistaMusica[] {
  return [
    pista({
      id: MUSICA_POR_DEFECTO, titulo: 'Deck the Halls', autor: 'Dizzy Crow', tematica: 'Navideno', duracionSegundos: 118, bytes: 1.4 * MB,
      licencia: 'CC0 1.0', urlLicencia: 'https://creativecommons.org/publicdomain/zero/1.0/', requiereAtribucion: false,
      atribucion: 'Arreglo de dominio público; versión convertida a Opus.', fuente: 'https://opengameart.org/', porDefecto: true, descargada: true,
    }),
    pista({ id: 'jingle-bells-piano', titulo: 'Jingle Bells (piano)', autor: 'Kevin MacLeod', tematica: 'Navideno', duracionSegundos: 132, bytes: 2.1 * MB, descargada: true }),
    pista({ id: 'ganar-el-premio', titulo: 'Ganar el premio', autor: 'Kevin MacLeod', tematica: 'Programa de concursos', duracionSegundos: 96, bytes: 1.8 * MB }),
    pista({ id: 'cuenta-regresiva', titulo: 'Cuenta regresiva', autor: 'Kevin MacLeod', tematica: 'Programa de concursos', duracionSegundos: 74, bytes: 1.2 * MB }),
    pista({ id: 'fiesta-en-el-patio', titulo: 'Fiesta en el patio', autor: 'Kevin MacLeod', tematica: 'Fiesta / Latino', duracionSegundos: 185, bytes: 3.4 * MB, vozNoVerificada: true }),
    pista({ id: 'cumbia-de-oficina', titulo: 'Cumbia de oficina', autor: 'Kevin MacLeod', tematica: 'Fiesta / Latino', duracionSegundos: 151, bytes: 2.7 * MB, descargada: true }),
    pista({ id: 'pasillo-oscuro', titulo: 'Pasillo oscuro', autor: 'Kevin MacLeod', tematica: 'Suspenso / tension', duracionSegundos: 203, bytes: 3.9 * MB }),
    pista({
      id: 'nivel-uno', titulo: 'Nivel uno', autor: 'Eric Skiff', tematica: 'Retro 8-bit', duracionSegundos: 112, bytes: 1.6 * MB,
      licencia: 'CC BY 3.0', urlLicencia: 'https://creativecommons.org/licenses/by/3.0/', fuente: 'https://opengameart.org/content/ejemplo',
      url: 'https://opengameart.org/sites/default/files/ejemplo.mp3',
    }),
    pista({ id: 'feria-de-pueblo', titulo: 'Feria de pueblo', autor: 'Kevin MacLeod', tematica: 'Circo y comedia (feria)', duracionSegundos: 88, bytes: 1.5 * MB }),
  ];
}

export interface OpcionesMusicaSimulada {
  /** Lo que tarda una descarga simulada (el servidor real no da progreso). */
  descargaMs?: number;
  /** Lo que tarda en responder el catálogo. */
  listarMs?: number;
  /** Ids que fallan la primera vez que se descargan (para ver el estado de error). */
  fallaLaPrimera?: string[];
}

/** Imita /api/musica en el navegador: descargas con retraso, un 409 si ya se baja y fallos de ejemplo. */
export class MusicaSimulada implements ApiMusica {
  private pistas = catalogoDeEjemplo();
  private readonly bajando = new Set<string>();
  private readonly fallaron = new Set<string>();

  constructor(private readonly opciones: OpcionesMusicaSimulada = {}) {}

  async listar(): Promise<PistaMusica[]> {
    await this.espera(this.opciones.listarMs ?? 150);
    return this.pistas.map((p) => ({ ...p }));
  }

  async descargar(id: string): Promise<PistaMusica> {
    const p = this.pistas.find((x) => x.id === id);
    if (!p) throw new ErrorApi(404, 'La canción ya no está en el catálogo');
    if (this.bajando.has(id)) throw new ErrorApi(409, 'Esa canción ya se está descargando');
    this.bajando.add(id);
    try {
      await this.espera(this.opciones.descargaMs ?? 1800);
      if ((this.opciones.fallaLaPrimera ?? []).includes(id) && !this.fallaron.has(id)) {
        this.fallaron.add(id);
        throw new ErrorApi(502, 'La fuente original no respondió');
      }
      p.descargada = true;
      return { ...p };
    } finally {
      this.bajando.delete(id);
    }
  }

  async borrar(id: string): Promise<void> {
    const p = this.pistas.find((x) => x.id === id);
    if (!p) throw new ErrorApi(404, 'La canción ya no está en el catálogo');
    if (!p.porDefecto) p.descargada = false;
  }

  private espera(ms: number): Promise<void> {
    return ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve();
  }
}
