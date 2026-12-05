import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { TEXTOS } from '../../core/textos';

export type TipoBoton =
  | 'accion'
  | 'secundario'
  | 'siguiente'
  | 'peligro'
  | 'exito'
  | 'equipo-a'
  | 'equipo-b'
  | 'fantasma';
export type EstadoBoton = 'normal' | 'presionado' | 'deshabilitado' | 'esperando';

/**
 * Botón del staff (Figma 95:30): Normal, Presionado, Deshabilitado, Esperando.
 * Se dispara en `pointerdown` (no espera al click: el celular responde al instante) y con Enter/Espacio.
 * Mínimo 48 px de alto. Mientras espera la respuesta del servidor no se puede volver a tocar.
 */
@Component({
  selector: 'app-boton-staff',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': '"t-" + tipo() + " e-" + estado() + " " + tamano()' },
  template: `
    <button
      type="button"
      [disabled]="estado() === 'deshabilitado'"
      [attr.aria-busy]="estado() === 'esperando'"
      [attr.aria-label]="etiqueta() || null"
      (pointerdown)="alPresionar($event)"
      (pointerup)="presionado.set(false)"
      (pointerleave)="presionado.set(false)"
      (pointercancel)="presionado.set(false)"
      (click)="alClick($event)"
    >
      @if (estado() === 'esperando') {
        <span class="giro" aria-hidden="true"></span>
        <span>{{ esperandoTexto }}</span>
      } @else {
        @if (icono()) {
          <img class="icono" [src]="'/assets/iconos/' + icono() + '.svg'" alt="" width="30" height="30" />
        }
        <span class="contenido"><ng-content /></span>
      }
    </button>
  `,
  styleUrl: './boton-staff.scss',
})
export class BotonStaff {
  readonly tipo = input<TipoBoton>('accion');
  readonly tamano = input<'normal' | 'grande' | 'chico'>('normal');
  readonly deshabilitado = input(false);
  readonly esperando = input(false);
  readonly icono = input<string | null>(null);
  readonly etiqueta = input<string | null>(null);
  readonly pulsar = output<void>();

  protected readonly esperandoTexto = TEXTOS.staff.esperando;
  protected readonly presionado = signal(false);
  readonly estado = computed<EstadoBoton>(() => {
    if (this.esperando()) return 'esperando';
    if (this.deshabilitado()) return 'deshabilitado';
    return this.presionado() ? 'presionado' : 'normal';
  });

  protected alPresionar(e: PointerEvent) {
    if (e.button !== 0 || this.estado() !== 'normal') return;
    this.presionado.set(true);
    this.pulsar.emit();
  }

  /** Solo el click de teclado (detail 0): el de puntero ya se atendió en pointerdown. */
  protected alClick(e: MouseEvent) {
    if (e.detail === 0 && this.estado() === 'normal') this.pulsar.emit();
  }
}
