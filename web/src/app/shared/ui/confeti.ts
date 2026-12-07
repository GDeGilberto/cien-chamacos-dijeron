import { ChangeDetectionStrategy, Component } from '@angular/core';

const COLORES = ['#ffc62e', '#2ee59d', '#ff4d6d', '#4dc3ff', '#ffffff', '#b46bff'];

/** Lluvia de confeti decorativa (sin interacción). Con movimiento reducido queda quieta. Mismo patrón en cada render. */
@Component({
  selector: 'app-confeti',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `
    @for (c of piezas; track $index) {
      <i
        [style.left.px]="c.x"
        [style.background]="c.color"
        [style.animation-delay.ms]="c.retraso"
        [style.animation-duration.ms]="c.duracion"
        [style.--giro.deg]="c.giro"
        [style.--y.px]="c.y"
      ></i>
    }
  `,
  styles: `
    :host {
      position: absolute;
      inset: 0;
      z-index: 15;
      overflow: hidden;
      pointer-events: none;
    }
    i {
      position: absolute;
      top: -40px;
      width: 18px;
      height: 34px;
      border-radius: 3px;
      animation: cae linear 2 both;
    }
    @media (prefers-reduced-motion: reduce) {
      i {
        display: none;
      }
    }
    @keyframes cae {
      from {
        transform: translateY(0) rotate(var(--giro));
      }
      to {
        transform: translateY(1180px) rotate(calc(var(--giro) + 540deg));
      }
    }
  `,
})
export class Confeti {
  protected readonly piezas = Array.from({ length: 44 }, (_, i) => ({
    x: (i * 397) % 1920,
    y: (i * 211) % 1040,
    retraso: (i * 113) % 1200,
    duracion: 2800 + ((i * 251) % 1800),
    giro: (i * 47) % 360,
    color: COLORES[i % COLORES.length],
  }));
}
