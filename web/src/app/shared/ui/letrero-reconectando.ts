import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TEXTOS } from '../../core/textos';

/** Letrero central del tablero tras 3 s sin conexión (D-51). Los cortes breves solo muestran la píldora de la esquina. */
@Component({
  selector: 'app-letrero-reconectando',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'status', 'aria-live': 'polite' },
  template: `
    <p class="titulo">{{ t.reconectandoTitulo }}</p>
    <p class="detalle">{{ t.reconectandoDetalle }}</p>
  `,
  styles: `
    :host {
      position: absolute;
      left: 50%;
      top: 50%;
      transform: translate(-50%, -50%);
      z-index: 70;
      padding: 44px 80px;
      border: 4px solid var(--color-gold-500);
      border-radius: 28px;
      background: var(--color-indigo-900);
      box-shadow: 0 24px 80px rgb(0 0 0 / 60%);
      text-align: center;
    }
    .titulo {
      font: 400 96px/1.1 var(--fuente-titulo);
      color: var(--color-gold-500);
    }
    .detalle {
      margin-top: 16px;
      font: 700 30px/1.3 var(--fuente-texto);
      color: #fff;
    }
  `,
})
export class LetreroReconectando {
  protected readonly t = TEXTOS.tablero;
}
