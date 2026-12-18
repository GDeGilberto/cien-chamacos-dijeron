import { ChangeDetectionStrategy, Component, computed, input, model, output, signal } from '@angular/core';
import { TEXTOS } from '../../core/textos';

let siguiente = 0;

/** Para los códigos de 6 números que llegan al correo: quita lo que no es dígito y corta en 6. */
export const SOLO_CODIGO = (texto: string) => texto.replace(/\D/g, '').slice(0, 6);

/** Campo de texto de las pantallas de cuentas (Figma 17 · «campo»): etiqueta en mayúsculas y una entrada de 56 px. */
@Component({
  selector: 'app-campo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label class="c-rotulo etiqueta" [for]="id">{{ etiqueta() }}</label>
    <div class="caja">
    <input
      #entrada
      [id]="id"
      [type]="tipoVisible()"
      [attr.autocomplete]="autocompletar()"
      [attr.inputmode]="modo()"
      [attr.maxlength]="largoMaximo()"
      [attr.aria-invalid]="malo() ? 'true' : null"
      [attr.aria-describedby]="descripcion()"
      autocapitalize="none"
      spellcheck="false"
      [value]="valor()"
      (input)="escribir(entrada)"
      (keydown.enter)="enter.emit()"
    />
    @if (tipo() === 'password') {
      <button
        type="button"
        class="ojo"
        [attr.aria-label]="verContrasena() ? t.ocultarContrasena : t.verContrasena"
        [attr.aria-pressed]="verContrasena()"
        (click)="verContrasena.set(!verContrasena())"
      >
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          <circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="2" />
          @if (verContrasena()) {
            <path d="M3 3l18 18" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          }
        </svg>
      </button>
    }
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 6px;
      width: 100%;
    }
    .etiqueta {
      color: var(--text-secondary);
    }
    .caja {
      position: relative;
    }
    input {
      box-sizing: border-box;
      width: 100%;
      min-height: 56px;
      padding: 0 16px;
      border: 2px solid var(--border-default);
      border-radius: var(--radius-md);
      background: var(--bg-surface);
      color: var(--text-primary);
      // 16 px o más: iOS no hace zoom al enfocar.
      font: 700 18px/1.2 var(--fuente-texto);
    }
    input:focus-visible {
      outline: 3px solid var(--text-primary);
      outline-offset: 2px;
    }
    .ojo {
      position: absolute;
      top: 0;
      right: 0;
      display: grid;
      place-items: center;
      // Zona de toque de 56 px, igual que el campo.
      width: 56px;
      height: 56px;
      border: 0;
      border-radius: var(--radius-md);
      background: none;
      color: var(--text-secondary);
      cursor: pointer;
    }
    .ojo:focus-visible {
      outline: 3px solid var(--text-primary);
      outline-offset: -3px;
    }
    :host(:has(.ojo)) input {
      padding-right: 56px;
    }
    input[aria-invalid='true'] {
      border-color: var(--color-red-500);
    }
  `,
})
export class Campo {
  readonly etiqueta = input.required<string>();
  readonly tipo = input<'text' | 'email' | 'password'>('text');
  readonly autocompletar = input<string>('off');
  readonly modo = input<'text' | 'email' | 'numeric'>('text');
  readonly largoMaximo = input<number | null>(null);
  readonly malo = input(false);
  /** Id del texto de error que describe este campo, si lo hay. */
  readonly descripcion = input<string | null>(null);
  /** Limpia lo que se escribe o se pega; el campo muestra siempre el resultado (Angular no repinta un valor que no cambió). */
  readonly normalizar = input<(texto: string) => string>((t) => t);
  readonly valor = model('');
  readonly enter = output<void>();

  protected readonly id = `campo-${++siguiente}`;
  protected readonly t = TEXTOS.cuentas;
  protected readonly verContrasena = signal(false);
  protected readonly tipoVisible = computed(() => (this.tipo() === 'password' && this.verContrasena() ? 'text' : this.tipo()));

  protected escribir(entrada: HTMLInputElement) {
    const limpio = this.normalizar()(entrada.value);
    entrada.value = limpio;
    this.valor.set(limpio);
  }
}
