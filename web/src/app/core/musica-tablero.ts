import { DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { VistaTablero } from './contratos';
import { MUSICA_POR_DEFECTO, RUTA_MUSICA_POR_DEFECTO, urlDeArchivo } from './musica';
import { ServicioSonido } from './sonido/servicio-sonido';
import { AudioMinimo, FABRICA_AUDIO } from './vista-previa';

export const VOLUMEN_MUSICA = 0.25;
/** Mientras suena un efecto grande (emoción, fanfarria...) la música baja a este volumen. */
export const VOLUMEN_ATENUADO = 0.1;
export const MS_ATENUADO = 2500;
/** Espera antes de reintentar una canción que falla: 2 s y luego el doble, hasta 30 s (D-51). */
export const MS_REINTENTO_BASE = 2000;
export const MS_REINTENTO_MAX = 30000;

/** Espera del reintento número `intento` (0, 1, 2…). */
export function esperaReintentoMusica(intento: number): number {
  return Math.min(MS_REINTENTO_MAX, MS_REINTENTO_BASE * 2 ** intento);
}

/**
 * Música de la partida en el tablero (D-49): la canción de `comun.musica`, en bucle y a volumen bajo.
 * Se precarga al recibir la vista y empieza cuando el sonido del tablero está activado (mismo desbloqueo y mismo
 * silencio que los efectos; el staff manda sobre ambos). Sigue sonando en la pausa de la partida y se suelta al terminar.
 * Su volumen es la base (0.25; 0.1 mientras suena un efecto grande) por `volumenMusica`, la barra propia de la música (D-51).
 * Si la canción falla o el navegador rechaza `play()`, reintenta con espera creciente y `fallando` avisa al tablero.
 */
@Injectable({ providedIn: 'root' })
export class MusicaTablero {
  private readonly fabrica = inject(FABRICA_AUDIO);
  private readonly sonido = inject(ServicioSonido);

  private audio: AudioMinimo | null = null;
  private idCargado: string | null = null;
  private sonando = false;
  /** Lo que debería estar sonando ahora (hay canción, sonido activo y no silenciado), haya arrancado o no. */
  private deseado = false;
  /** Ruta que tiene cargada el audio (la elegida o la de por defecto tras un fallo). */
  private urlActual = '';
  /** Cada `play()` suma uno: la respuesta de uno viejo (ya reemplazado) se ignora. */
  private generacion = 0;
  private intentos = 0;
  private reintento: ReturnType<typeof setTimeout> | null = null;
  /** La canción no suena aunque debería: el tablero muestra "⚠ La canción no suena · reintentando" (D-51). */
  readonly fallando = signal(false);
  private temporizador: ReturnType<typeof setTimeout> | null = null;
  /** Qué debe sonar según la última vista: null = nada. `sonar` hoy siempre es true (la pausa no la corta); queda por si el staff la quiere cortar. */
  private readonly objetivo = signal<{ id: string; sonar: boolean } | null>(null);
  private readonly atenuada = signal(false);

  constructor() {
    effect(() => {
      const o = this.objetivo();
      const permitido = this.sonido.listo() && !this.sonido.silenciado() && this.sonido.musica() && this.sonido.volumenMusica() > 0;
      const baja = this.atenuada();
      const factor = this.sonido.volumenMusica();
      untracked(() => this.aplicar(o, permitido, baja, factor));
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

  private aplicar(o: { id: string; sonar: boolean } | null, permitido: boolean, baja: boolean, factor: number) {
    if (!o) {
      this.soltar();
      return;
    }
    if (!this.audio || this.idCargado !== o.id) this.cargar(o.id);
    const audio = this.audio!;
    audio.volume = (baja ? VOLUMEN_ATENUADO : VOLUMEN_MUSICA) * factor;
    this.deseado = o.sonar && permitido;
    if (this.deseado) {
      if (!this.sonando && !this.reintento) this.reproducir(audio);
    } else {
      this.cancelarReintento();
      this.fallando.set(false);
      if (this.sonando) {
        this.sonando = false;
        audio.pause();
      }
    }
  }

  private reproducir(audio: AudioMinimo) {
    this.sonando = true;
    const n = ++this.generacion;
    audio.play().then(
      () => {
        if (this.audio !== audio || n !== this.generacion) return;
        this.intentos = 0;
        this.cancelarReintento();
        this.fallando.set(false);
      },
      () => {
        if (this.audio !== audio || n !== this.generacion) return;
        this.sonando = false;
        this.fallar();
      },
    );
  }

  /** Falló la canción o el navegador no dejó tocarla: se avisa y se reintenta con espera creciente. */
  private fallar() {
    if (!this.deseado) return;
    this.fallando.set(true);
    if (this.reintento) return;
    this.reintento = setTimeout(() => {
      this.reintento = null;
      const audio = this.audio;
      if (!audio || !this.deseado || this.sonando) return;
      // Volver a asignar la fuente obliga al navegador a pedir el archivo otra vez.
      audio.src = this.urlActual;
      this.reproducir(audio);
    }, esperaReintentoMusica(this.intentos++));
  }

  private cancelarReintento() {
    if (this.reintento) clearTimeout(this.reintento);
    this.reintento = null;
  }

  private cargar(id: string) {
    this.soltar();
    const audio = this.fabrica();
    this.audio = audio;
    this.idCargado = id;
    audio.loop = true;
    audio.preload = 'auto';
    audio.volume = VOLUMEN_MUSICA * this.sonido.volumenMusica();
    this.urlActual = urlDeArchivo(id);
    audio.src = this.urlActual;
    // Si el archivo no está (404) o no se puede leer, suena la de por defecto: nunca queda el tablero mudo por esto.
    // Se decide por lo que debería sonar, no por `sonando`: un `play()` rechazado por el mismo fallo ya lo bajó a false.
    // Si falla también la de por defecto, se reintenta con espera creciente.
    audio.addEventListener('error', () => {
      if (this.audio !== audio) return;
      this.sonando = false;
      this.generacion++; // lo que conteste el play() anterior ya no vale
      if (!this.urlActual.endsWith(RUTA_MUSICA_POR_DEFECTO)) {
        this.urlActual = RUTA_MUSICA_POR_DEFECTO;
        audio.src = this.urlActual;
        if (this.deseado) this.reproducir(audio);
        return;
      }
      this.fallar();
    });
  }

  private soltar() {
    const a = this.audio;
    this.audio = null;
    this.idCargado = null;
    this.sonando = false;
    this.deseado = false;
    this.intentos = 0;
    this.generacion++;
    this.cancelarReintento();
    this.fallando.set(false);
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
