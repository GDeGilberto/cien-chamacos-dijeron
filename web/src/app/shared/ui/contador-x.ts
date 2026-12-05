import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Contador de X (Figma 88:163): 3 cuadros; los marcados en rojo. */
@Component({
  selector: 'app-contador-x',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': '"v-" + variante()', role: 'img', '[attr.aria-label]': 'etiqueta()' },
  template: `
    @for (i of [1, 2, 3]; track i) {
      <span class="x" [class.marcada]="i <= xs()" aria-hidden="true">X</span>
    }
  `,
  styles: `
    :host { display: flex; gap: 12px; }
    .x {
      display: grid; place-items: center; width: 76px; height: 76px; border-radius: 14px;
      font: 400 56px/1 var(--fuente-titulo); color: var(--color-blue-200); background: var(--color-blue-700); opacity: 0.55;
    }
    .marcada { color: #fff; background: var(--efecto-x); box-shadow: 0 0 24px rgb(255 59 78 / 80%); opacity: 1; }
    :host(.v-celular) { gap: 8px; }
    :host(.v-celular) .x { width: 44px; height: 44px; border-radius: 12px; font-size: 28px; }
    :host(.v-presentador) .x { width: 64px; height: 56px; color: var(--color-cream-500); background: var(--color-cream-50); border: 2px solid var(--color-cream-400); opacity: 1; font-size: 40px; }
    :host(.v-presentador) .marcada { color: #fff; background: var(--efecto-x); border-color: transparent; box-shadow: none; }
  `,
})
export class ContadorX {
  readonly xs = input.required<number>();
  readonly variante = input<'tablero' | 'celular' | 'presentador'>('tablero');
  protected readonly etiqueta = computed(() => `${this.xs()} de 3 errores`);
}
