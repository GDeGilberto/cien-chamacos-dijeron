import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TEXTOS } from '../../core/textos';

/** Cómo está la pantalla grande (R-SAL-11): en vivo, o perdida y al tocar se vuelve a conectar. */
@Component({
  selector: 'app-estado-pantalla',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (estado() === 'viva') {
      <span class="chip viva" role="img" [attr.aria-label]="t.viva">
        <svg viewBox="0 0 20 18" aria-hidden="true"><rect x="1.5" y="2" width="17" height="11" rx="2" /><path d="M6.5 16.5h7" /></svg>
        @if (!compacto()) {
          <span aria-hidden="true">{{ t.enVivo }}</span>
        }
      </span>
    } @else {
      <a class="chip perdida" routerLink="/conectar" queryParamsHandling="preserve" [attr.aria-label]="t.perdida">
        <svg viewBox="0 0 20 18" aria-hidden="true"><rect x="1.5" y="2" width="17" height="11" rx="2" /><path d="M6.5 16.5h7M3 1l14 16" /></svg>
      </a>
    }
  `,
  styles: `
    :host {
      display: flex;
    }
    .chip {
      position: relative;
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 4px 8px;
      border: 1.5px solid currentColor;
      border-radius: var(--radius-pill);
      font-size: 13px;
      font-weight: 700;
      white-space: nowrap;
    }
    .viva {
      color: var(--text-success);
    }
    .perdida {
      color: var(--text-danger);
    }
    /* El dibujo es pequeño; lo que se toca, no. */
    .perdida::after {
      content: '';
      position: absolute;
      inset: -10px -4px;
    }
    svg {
      width: 20px;
      height: 18px;
      fill: none;
      stroke: currentColor;
      stroke-width: 2;
      stroke-linecap: round;
    }
  `,
})
export class EstadoPantalla {
  readonly estado = input.required<'viva' | 'perdida'>();
  /** Con la ronda a la vista no cabe el texto: queda solo el icono. */
  readonly compacto = input(false);
  protected readonly t = TEXTOS.pantallaStaff;
}
