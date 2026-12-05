import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TipoPausa } from '../../../core/contratos';
import { TEXTOS } from '../../../core/textos';

/** P-TAB-25 Pausa y P-TAB-29 Staff reconectando: velo negro al 70 % sobre el tablero. */
@Component({
  selector: 'app-pausa-tablero',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'status' },
  template: `
    <p class="titulo">{{ t.pausa }}</p>
    <p class="detalle">{{ tipo() === 'Operativa' ? t.pausaOperativa : t.pausaSistema }}</p>
  `,
  styles: `
    :host {
      position: absolute; inset: 0; z-index: 15; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px;
      background: rgb(0 0 0 / var(--opacity-pausa-velo)); animation: velo var(--motion-base) ease-out both;
    }
    .titulo { font: 400 300px/1 var(--fuente-titulo); color: var(--color-gold-500); }
    .detalle { font: 700 44px/1.2 var(--fuente-texto); color: #fff; }
    @keyframes velo { from { opacity: 0; } }
  `,
})
export class PausaTablero {
  readonly tipo = input.required<TipoPausa>();
  protected readonly t = TEXTOS.tablero;
}
