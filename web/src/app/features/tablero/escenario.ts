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
  template: `<div class="lienzo" [style.transform]="'scale(' + escala() + ')'"><ng-content /></div>`,
  styles: `
    :host { position: fixed; inset: 0; display: grid; place-items: center; overflow: hidden; background: var(--bg-base); }
    .lienzo {
      position: relative; flex: none; width: ${ANCHO}px; height: ${ALTO}px; overflow: hidden;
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
