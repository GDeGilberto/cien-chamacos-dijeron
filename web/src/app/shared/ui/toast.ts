import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/**
 * Toast del staff: aviso transitorio flotante, fijo abajo y centrado, que no ocupa lugar en la pantalla.
 * Quien lo muestra decide cuándo quitarlo (se descarta solo en unos segundos) y escucha `cerrar` para el botón.
 */
@Component({
  selector: 'app-toast',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.error]': 'error()', role: 'status', 'aria-live': 'polite' },
  template: `
    <p class="mensaje">{{ texto() }}</p>
    <button type="button" class="cerrar" [attr.aria-label]="etiquetaCerrar()" (click)="cerrar.emit()">
      <span aria-hidden="true">×</span>
    </button>
  `,
  styles: `
    :host {
      position: fixed; left: 50%; bottom: max(16px, env(safe-area-inset-bottom)); z-index: 50; transform: translateX(-50%);
      display: flex; align-items: center; gap: 8px; width: min(calc(100vw - 28px), 460px); padding: 8px 8px 8px 16px;
      border: 2px solid var(--color-green-700); border-radius: var(--radius-lg); background: var(--color-navy-900);
      color: var(--text-primary); box-shadow: 0 8px 24px rgb(0 0 0 / 45%);
    }
    :host(.error) { border-color: var(--color-red-500); color: var(--text-danger); }
    .mensaje { flex: 1; min-width: 0; margin: 0; font: 700 16px/1.35 var(--fuente-texto); }
    .cerrar {
      flex: none; min-width: 44px; min-height: 44px; border: 0; border-radius: var(--radius-lg); background: transparent;
      color: inherit; font: 700 28px/1 var(--fuente-texto); cursor: pointer;
    }
    .cerrar:focus-visible { outline: 3px solid var(--color-cyan-400); outline-offset: 2px; }
    @media (prefers-reduced-motion: no-preference) {
      :host { animation: sube 160ms ease-out both; }
    }
    @keyframes sube { from { opacity: 0; translate: 0 12px; } to { opacity: 1; translate: 0 0; } }
  `,
})
export class Toast {
  readonly texto = input.required<string>();
  readonly error = input(false);
  readonly etiquetaCerrar = input('Cerrar aviso');
  readonly cerrar = output<void>();
}
