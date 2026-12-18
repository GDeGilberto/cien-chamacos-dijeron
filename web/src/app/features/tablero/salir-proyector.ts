import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TEXTOS } from '../../core/textos';

/** Cuánto se queda a la vista después del último movimiento. */
export const SALIR_VISIBLE_MS = 3000;

/** El proyector no muestra botones al público: «Salir» aparece al mover el ratón, tocar o teclear, y se oculta solo (R-SAL-09). */
@Component({
  selector: 'app-salir-proyector',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:pointermove)': 'mostrar()',
    '(document:pointerdown)': 'mostrar()',
    '(document:keydown)': 'mostrar()',
  },
  template: `<a routerLink="/" queryParamsHandling="preserve" [class.visible]="visible()">{{ t }}</a>`,
  styles: `
    a { position: fixed; top: 16px; left: 16px; z-index: 40; display: inline-flex; align-items: center; min-height: 48px; padding: 0 20px; border: 2px solid rgb(255 255 255 / 60%); border-radius: 999px; background: rgb(0 0 0 / 80%); color: #fff; font: 700 18px/1 var(--fuente-texto); text-decoration: none; opacity: 0; pointer-events: none; transition: opacity 0.2s; }
    a.visible, a:focus-visible { opacity: 1; pointer-events: auto; }
  `,
})
export class SalirProyector {
  protected readonly t = TEXTOS.salir.proyector;
  protected readonly visible = signal(false);
  private temporizador: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.temporizador));
  }

  protected mostrar() {
    this.visible.set(true);
    clearTimeout(this.temporizador);
    this.temporizador = setTimeout(() => this.visible.set(false), SALIR_VISIBLE_MS);
  }
}
