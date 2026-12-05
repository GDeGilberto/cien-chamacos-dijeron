import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';

export const ANCHO = 1920;
export const ALTO = 1080;

export function escalaPara(ancho: number, alto: number): number {
  return Math.min(ancho / ANCHO, alto / ALTO);
}

/** Escenario fijo de 1920×1080 escalado a la ventana; si no es 16:9, barras con bg/base (letterbox). */
@Component({
  selector: 'app-escenario',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="lienzo" [style.transform]="'translate(-50%, -50%) scale(' + escala() + ')'"><ng-content /></div>`,
  styles: `
    :host { position: fixed; inset: 0; overflow: hidden; background: var(--bg-base); }
    /* Centrado por el centro del lienzo: escalar desde ahí nunca lo descentra ni lo recorta. */
    .lienzo {
      position: absolute; left: 50%; top: 50%; width: ${ANCHO}px; height: ${ALTO}px; overflow: hidden;
      background: var(--efecto-fondo-tablero); transform-origin: center;
    }
  `,
})
export class Escenario {
  protected readonly escala = signal(1);

  constructor() {
    const medir = () => this.escala.set(escalaPara(window.innerWidth, window.innerHeight));
    medir();
    window.addEventListener('resize', medir);
    inject(DestroyRef).onDestroy(() => window.removeEventListener('resize', medir));
  }
}
