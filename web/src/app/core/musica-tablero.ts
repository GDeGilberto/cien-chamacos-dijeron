import { DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { VistaTablero } from './contratos';
import { MUSICA_POR_DEFECTO, RUTA_MUSICA_POR_DEFECTO, urlDeArchivo } from './musica';
import { ServicioSonido } from './sonido/servicio-sonido';
import { AudioMinimo, FABRICA_AUDIO } from './vista-previa';

export const VOLUMEN_MUSICA = 0.25;
/** Mientras suena un efecto grande (emoción, fanfarria...) la música baja a este volumen. */
export const VOLUMEN_ATENUADO = 0.1;
export const MS_ATENUADO = 2500;

/**
 * Música de la partida en el tablero (D-49): la canción de `comun.musica`, en bucle y a volumen bajo.
 * Se precarga al recibir la vista y empieza cuando el sonido del tablero está activado (mismo desbloqueo y mismo
 * silencio que los efectos; el staff manda sobre ambos). Sigue sonando en la pausa de la partida y se suelta al terminar.
 */
@Injectable({ providedIn: 'root' })
export class MusicaTablero {
  private readonly fabrica = inject(FABRICA_AUDIO);
  private readonly sonido = inject(ServicioSonido);

  private audio: AudioMinimo | null = null;
  private idCargado: string | null = null;
  private sonando = false;
  private temporizador: ReturnType<typeof setTimeout> | null = null;
  /** Qué debe sonar según la última vista: null = nada. `sonar` hoy siempre es true (la pausa no la corta); queda por si el staff la quiere cortar. */
  private readonly objetivo = signal<{ id: string; sonar: boolean } | null>(null);
  private readonly atenuada = signal(false);

  constructor() {
    effect(() => {
      const o = this.objetivo();
      const permitido = this.sonido.listo() && !this.sonido.silenciado() && this.sonido.musica() && this.sonido.volumen() > 0;
      const baja = this.atenuada();
      untracked(() => this.aplicar(o, permitido, baja));
    });
    // Cada efecto grande baja la música unos segundos.
    let visto = this.sonido.efectoGrande();
    effect(() => {
      const n = this.sonido.efectoGrande();
      untracked(() => {
        if (n === visto) return;
        visto = n;
        this.atenuar();
      });
    });
    inject(DestroyRef).onDestroy(() => {
      if (this.temporizador) clearTimeout(this.temporizador);
      this.soltar();
    });
  }

  /** El tablero llama esto con cada vista nueva. */
  alVer(vista: VistaTablero | null) {
    const c = vista?.comun;
    if (!c || c.fase === 'Terminada' || c.fase === 'Abandonada') {
      this.objetivo.set(null);
      return;
    }
    const musica = c.musica || MUSICA_POR_DEFECTO;
    const actual = this.objetivo();
    const sonar = true; // D-50: la música sigue en la pausa de la partida
    if (actual?.id !== musica || actual.sonar !== sonar) this.objetivo.set({ id: musica, sonar });
  }

  private aplicar(o: { id: string; sonar: boolean } | null, permitido: boolean, baja: boolean) {
    if (!o) {
      this.soltar();
      return;
    }
    if (!this.audio || this.idCargado !== o.id) this.cargar(o.id);
    const audio = this.audio!;
    audio.volume = baja ? VOLUMEN_ATENUADO : VOLUMEN_MUSICA;
    if (o.sonar && permitido) {
      if (this.sonando) return;
      this.sonando = true;
      audio.play().catch(() => (this.sonando = false));
    } else if (this.sonando) {
      this.sonando = false;
      audio.pause();
    }
  }

  private cargar(id: string) {
    this.soltar();
    const audio = this.fabrica();
    this.audio = audio;
    this.idCargado = id;
    audio.loop = true;
    audio.preload = 'auto';
    audio.volume = VOLUMEN_MUSICA;
    audio.src = urlDeArchivo(id);
    // Si el archivo no está (404) o no se puede leer, suena la de por defecto: nunca queda el tablero mudo por esto.
    audio.addEventListener('error', () => {
      if (this.audio !== audio || audio.src.endsWith(RUTA_MUSICA_POR_DEFECTO)) return;
      audio.src = RUTA_MUSICA_POR_DEFECTO;
      if (this.sonando) audio.play().catch(() => (this.sonando = false));
    });
  }

  private soltar() {
    const a = this.audio;
    this.audio = null;
    this.idCargado = null;
    this.sonando = false;
    if (a) {
      a.pause();
      a.src = '';
    }
  }

  private atenuar() {
    this.atenuada.set(true);
    if (this.temporizador) clearTimeout(this.temporizador);
    this.temporizador = setTimeout(() => this.atenuada.set(false), MS_ATENUADO);
  }
}
