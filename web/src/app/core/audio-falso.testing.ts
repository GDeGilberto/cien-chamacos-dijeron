import { AudioMinimo } from './vista-previa';

/** Audio falso para pruebas: anota qué se le pidió y deja disparar eventos a mano. */
export class AudioFalso implements AudioMinimo {
  src = '';
  volume = 1;
  loop = false;
  preload = '';
  currentTime = 0;
  jugando = false;
  plays = 0;
  rechazaPlay = false;
  private readonly oyentes: Record<string, (() => void)[]> = {};

  play(): Promise<void> {
    this.plays++;
    if (this.rechazaPlay) return Promise.reject(new Error('NotAllowedError'));
    this.jugando = true;
    return Promise.resolve();
  }

  pause(): void {
    this.jugando = false;
  }

  addEventListener(tipo: string, oyente: () => void): void {
    (this.oyentes[tipo] ??= []).push(oyente);
  }

  emitir(tipo: string): void {
    (this.oyentes[tipo] ?? []).forEach((o) => o());
  }
}

/** Fábrica que guarda cada audio creado. */
export function fabricaFalsa() {
  const creados: AudioFalso[] = [];
  return {
    creados,
    fabrica: () => {
      const a = new AudioFalso();
      creados.push(a);
      return a;
    },
  };
}
