import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { AvisoPantalla } from '../../core/conexion-juego';

/** Aviso (Figma 95:74): deshacer, comando rechazado, reconectando. Dura 3 s (lo controla quien lo muestra). */
@Component({
  selector: 'app-aviso',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': '"v-" + variante() + " t-" + aviso().tipo', role: 'status', 'aria-live': 'polite' },
  template: `
    <p class="titulo">{{ aviso().titulo }}</p>
    @if (aviso().detalle) {
      <p class="detalle">{{ aviso().detalle }}</p>
    }
  `,
  styles: `
    :host {
      display: block; padding: 12px 14px; border: 2px solid var(--color-red-500); border-radius: 12px;
      background: var(--color-navy-900); color: #fff; box-shadow: 0 8px 24px rgb(0 0 0 / 40%);
      animation: entra var(--motion-base) ease-out both;
    }
    :host(.t-Deshacer), :host(.t-Reconectando) { border-color: var(--color-gold-500); }
    :host(.t-Control) { border-color: var(--color-green-500); }
    :host(.t-Control) .titulo { color: var(--color-green-500); }
    :host(.t-Deshacer) .titulo, :host(.t-Reconectando) .titulo { color: var(--color-gold-500); }
    .titulo { font: 800 16px/1.3 var(--fuente-texto); text-transform: uppercase; }
    .detalle { margin-top: 4px; font: 700 16px/1.35 var(--fuente-texto); color: var(--color-blue-200); }
    /* Toast del staff: flota arriba, una línea, no recibe toques y no mueve nada de la pantalla. */
    :host(.v-toast) {
      position: fixed; top: max(52px, calc(env(safe-area-inset-top) + 40px)); left: 14px; right: 14px; z-index: 50;
      max-width: 460px; margin: 0 auto; padding: 10px 16px; border-radius: 12px; text-align: center; pointer-events: none;
    }
    :host(.v-toast) .detalle { display: none; }
    :host(.v-tablero) { padding: 18px 40px; border-width: 4px; border-radius: 24px; background: var(--color-indigo-900); text-align: center; }
    :host(.v-tablero) .titulo { font: 400 44px/1.2 var(--fuente-titulo); }
    :host(.v-tablero) .detalle { display: none; }
    :host(.v-presentador) { background: #fff; color: var(--color-plum-900); }
    :host(.v-presentador) .titulo { color: var(--color-amber-600); }
    :host(.v-presentador) .detalle { color: var(--color-plum-600); }
    @keyframes entra { from { transform: translateY(-12px); opacity: 0; } to { transform: none; opacity: 1; } }
  `,
})
export class Aviso {
  readonly aviso = input.required<Omit<AvisoPantalla, 'tipo'> & { tipo: AvisoPantalla['tipo'] | 'Reconectando' | 'Control' }>();
  readonly variante = input<'celular' | 'tablero' | 'presentador' | 'toast'>('celular');
}
