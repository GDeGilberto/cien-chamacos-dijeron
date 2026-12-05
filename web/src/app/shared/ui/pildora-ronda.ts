import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RondaVista } from '../../core/contratos';
import { TEXTOS } from '../../core/textos';

/** Píldora "RONDA 2 DE 4 ×2" (Figma 88:155). */
@Component({
  selector: 'app-pildora-ronda',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': '"v-" + variante()' },
  template: `
    <span class="ronda">{{ variante() === 'tablero' || variante() === 'cara' ? textos.ronda(ronda().numero, ronda().total) : textos.rondaCorta(ronda().numero, ronda().total) }}</span>
    <span class="mult">{{ textos.multiplicador(ronda().multiplicador) }}</span>
  `,
  styles: `
    :host { display: inline-flex; align-items: center; gap: 20px; padding: 10px 12px 10px 36px; border: 3px solid var(--color-gold-500); border-radius: 999px; background: var(--color-indigo-800); }
    .ronda { font: 400 40px/1.2 var(--fuente-titulo); color: #fff; white-space: nowrap; }
    .mult { padding: 2px 26px; border-radius: 999px; font: 400 58px/1.15 var(--fuente-titulo); color: var(--color-indigo-900); background: var(--efecto-oro); }
    :host(.v-cara) { gap: 10px; padding: 6px 26px; }
    :host(.v-cara) .ronda { font-size: 34px; }
    :host(.v-cara) .mult { padding: 0; font: 700 34px/1.2 var(--fuente-texto); color: var(--color-gold-500); background: none; }
    :host(.v-celular) { gap: 8px; padding: 2px 6px 2px 14px; border-width: 2px; background: var(--color-navy-800); }
    :host(.v-celular) .ronda { font-size: 20px; }
    :host(.v-celular) .mult { padding: 0 12px; font-size: 27px; }
    :host(.v-presentador) { gap: 6px; padding: 4px 14px; border: 2px solid var(--color-cream-400); background: #fff; }
    :host(.v-presentador) .ronda, :host(.v-presentador) .mult { padding: 0; font: 800 16px/1.2 var(--fuente-texto); color: var(--color-plum-900); background: none; }
    :host(.v-presentador) .mult { color: var(--color-amber-600); }
  `,
})
export class PildoraRonda {
  readonly ronda = input.required<RondaVista>();
  readonly variante = input<'tablero' | 'cara' | 'celular' | 'presentador'>('tablero');
  protected readonly textos = TEXTOS;
}
