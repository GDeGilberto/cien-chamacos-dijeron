import { DestroyRef, inject, Injectable, InjectionToken, signal } from '@angular/core';
import { MS_VISTA_PREVIA } from './musica';

/** Lo mínimo que se usa de un HTMLAudioElement; así las pruebas y el tablero pueden inyectar uno falso. */
export interface AudioMinimo {
  src: string;
  volume: number;
  loop: boolean;
  preload: string;
  currentTime: number;
  play(): Promise<void>;
  pause(): void;
  addEventListener(tipo: string, oyente: () => void): void;
}

export type FabricaAudio = () => AudioMinimo;

export const FABRICA_AUDIO = new InjectionToken<FabricaAudio>('FabricaAudio', {
  providedIn: 'root',
  factory: () => () => new Audio(),
});

/**
 * Vista previa de una canción: un solo audio a la vez, se corta a los 25 s, al elegir otra y al destruirse.
 * Se provee en el componente que la usa (no es de root) para que cerrar la pantalla la calle.
 */
@Injectable()
export class VistaPrevia {
  private readonly fabrica = inject(FABRICA_AUDIO);
  private audio: AudioMinimo | null = null;
  private corte: ReturnType<typeof setTimeout> | null = null;
  /** Id de la canción que suena. */
  readonly sonando = signal<string | null>(null);
  /** Id de la canción cuya vista previa falló. */
  readonly fallo = signal<string | null>(null);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.detener());
  }

  /** Suena `id` desde `url`; si ya sonaba, la detiene. */
  alternar(id: string, url: string): void {
    const yaSonaba = this.sonando() === id;
    this.detener();
    if (yaSonaba) return;
    this.fallo.set(null);
    const audio = this.fabrica();
    this.audio = audio;
    audio.preload = 'none';
    audio.volume = 0.8;
    audio.src = url;
    const fallar = () => {
      if (this.audio !== audio) return;
      this.detener();
      this.fallo.set(id);
    };
    audio.addEventListener('error', fallar);
    audio.addEventListener('ended', () => this.audio === audio && this.detener());
    this.sonando.set(id);
    this.corte = setTimeout(() => this.detener(), MS_VISTA_PREVIA);
    try {
      audio.play().catch(fallar);
    } catch {
      fallar();
    }
  }

  detener(): void {
    if (this.corte) clearTimeout(this.corte);
    this.corte = null;
    const a = this.audio;
    this.audio = null;
    this.sonando.set(null);
    if (a) {
      a.pause();
      a.src = '';
    }
  }
}
