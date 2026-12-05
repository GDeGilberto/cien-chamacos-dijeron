import { ChangeDetectionStrategy, Component, input, OnDestroy, output, signal } from '@angular/core';

export const MANTENER_MS = 800;

/**
 * Botón "mantén pulsado" (Figma 95:58): se dispara tras 800 ms sin soltar. Evita toques accidentales.
 * El relleno es un `scaleX` (solo transform) que dura lo mismo que la espera.
 */
@Component({
  selector: 'app-boton-mantener',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.cargando]': 'cargando()', '[class.listo]': 'listo()' },
  template: `
    <button
      type="button"
      [disabled]="deshabilitado()"
      (pointerdown)="empezar($event)"
      (pointerup)="soltar()"
      (pointerleave)="soltar()"
      (pointercancel)="soltar()"
      (keydown.enter)="empezarTeclado($event)"
      (keydown.space)="empezarTeclado($event)"
      (keyup.enter)="soltar()"
      (keyup.space)="soltar()"
      (contextmenu)="$event.preventDefault()"
    >
      <span class="relleno" aria-hidden="true"></span>
      <span class="texto">{{ listo() ? '¡LISTO!' : texto() }}</span>
    </button>
  `,
  styles: `
    :host { display: block; }
    button {
      position: relative; display: grid; place-items: center; width: 100%; min-height: 56px; padding: 6px 10px; overflow: hidden;
      border: 2px solid var(--color-red-500); border-radius: var(--radius-lg); background: var(--color-navy-800);
      font: 400 18px/1.15 var(--fuente-titulo); color: #fff; cursor: pointer; touch-action: none; user-select: none;
      -webkit-touch-callout: none;
    }
    button:disabled { opacity: var(--opacity-disabled); cursor: not-allowed; }
    .relleno { position: absolute; inset: 0; background: var(--color-red-700); transform: scaleX(0); transform-origin: left; }
    .texto { position: relative; }
    :host(.cargando) .relleno { transform: scaleX(1); transition: transform var(--motion-hold) linear; }
    :host(.listo) .relleno { transform: scaleX(1); }
  `,
})
export class BotonMantener implements OnDestroy {
  readonly texto = input.required<string>();
  readonly deshabilitado = input(false);
  readonly completar = output<void>();

  protected readonly cargando = signal(false);
  protected readonly listo = signal(false);
  private temporizador: ReturnType<typeof setTimeout> | null = null;
  private temporizadorListo: ReturnType<typeof setTimeout> | null = null;
  /** Tras completar, hay que soltar antes de volver a empezar: mantener pulsado no repite la acción. */
  private esperaSoltar = false;

  protected empezar(e: PointerEvent) {
    if (e.button !== 0) return;
    this.arrancar();
  }

  protected empezarTeclado(e: Event) {
    e.preventDefault();
    // La repetición automática del teclado no cuenta como otra pulsación.
    if ((e as KeyboardEvent).repeat || this.temporizador) return;
    this.arrancar();
  }

  protected soltar() {
    this.esperaSoltar = false;
    this.cancelar();
  }

  private arrancar() {
    if (this.deshabilitado() || this.esperaSoltar) return;
    this.cancelar();
    this.cargando.set(true);
    this.temporizador = setTimeout(() => {
      this.temporizador = null;
      this.cargando.set(false);
      this.listo.set(true);
      this.esperaSoltar = true;
      this.completar.emit();
      this.temporizadorListo = setTimeout(() => this.listo.set(false), 600);
    }, MANTENER_MS);
  }

  protected cancelar() {
    if (this.temporizador) clearTimeout(this.temporizador);
    this.temporizador = null;
    this.cargando.set(false);
  }

  ngOnDestroy(): void {
    this.cancelar();
    if (this.temporizadorListo) clearTimeout(this.temporizadorListo);
  }
}
