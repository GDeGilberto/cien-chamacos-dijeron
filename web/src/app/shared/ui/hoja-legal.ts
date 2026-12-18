import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, inject, input, output } from '@angular/core';
import { SeccionLegal } from '../../core/legal';
import { TEXTOS } from '../../core/textos';

/** Hoja inferior con un texto largo (términos o aviso de privacidad). No saca a la persona de la pantalla: lo escrito en el formulario se queda. */
@Component({
  selector: 'app-hoja-legal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'cerrar.emit()' },
  template: `
    <button type="button" class="velo" tabindex="-1" aria-hidden="true" (click)="cerrar.emit()"></button>
    <section class="hoja" role="dialog" aria-modal="true" [attr.aria-labelledby]="'hoja-legal-titulo'">
      <h2 id="hoja-legal-titulo" class="c-titulo">{{ titulo() }}</h2>
      <div class="texto" tabindex="0">
        @for (s of secciones(); track s.titulo) {
          <h3>{{ s.titulo }}</h3>
          <p class="c-cuerpo">{{ s.texto }}</p>
        }
      </div>
      <button type="button" class="entendido" (click)="cerrar.emit()">{{ t.entendido }}</button>
    </section>
  `,
  styles: `
    :host {
      position: fixed;
      inset: 0;
      z-index: 50;
    }
    .velo {
      position: absolute;
      inset: 0;
      width: 100%;
      border: 0;
      background: rgb(0 0 0 / 0.6);
      cursor: default;
    }
    .hoja {
      position: absolute;
      right: 0;
      bottom: 0;
      left: 0;
      display: flex;
      flex-direction: column;
      gap: 12px;
      box-sizing: border-box;
      max-width: 420px;
      max-height: 85dvh;
      margin: 0 auto;
      padding: 20px 18px 24px;
      border: 2px solid var(--border-default);
      border-bottom: 0;
      border-radius: 24px 24px 0 0;
      background: var(--bg-surface);
      color: var(--text-primary);
    }
    h2 {
      margin: 0;
      color: var(--text-accent);
      font-size: 26px;
    }
    h3 {
      margin: 12px 0 2px;
      font-size: 16px;
    }
    p {
      margin: 0;
      color: var(--text-secondary);
    }
    .texto {
      overflow-y: auto;
      overscroll-behavior: contain;
    }
    .texto:focus-visible,
    .entendido:focus-visible {
      outline: 3px solid var(--text-primary);
      outline-offset: 2px;
    }
    .entendido {
      min-height: 52px;
      border: 0;
      border-radius: var(--radius-md);
      background: var(--text-accent);
      color: var(--bg-base);
      font: inherit;
      font-weight: 800;
      cursor: pointer;
    }
  `,
})
export class HojaLegal {
  readonly titulo = input.required<string>();
  readonly secciones = input.required<readonly SeccionLegal[]>();
  readonly cerrar = output<void>();
  protected readonly t = TEXTOS.cuentas.crear.terminos;
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    // El foco entra a la hoja (al texto, para poder bajar con el teclado) y el que la abre lo recupera al cerrar.
    afterNextRender(() => this.el.nativeElement.querySelector<HTMLElement>('.texto')?.focus());
  }
}
