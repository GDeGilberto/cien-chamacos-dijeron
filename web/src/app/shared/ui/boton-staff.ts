import { ChangeDetectionStrategy, Component, computed, input, OnDestroy, output, signal } from '@angular/core';
import { TEXTOS } from '../../core/textos';
import { DetectorDeToque } from './toque';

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
 * Se dispara al soltar si el dedo no se movió más de 10 px (un scroll no es un toque) y con Enter/Espacio.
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
      (pointermove)="alMover($event)"
      (pointerup)="alSoltar($event)"
      (pointercancel)="soltar()"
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
export class BotonStaff implements OnDestroy {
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

  private readonly toque = new DetectorDeToque();

  protected alPresionar(e: PointerEvent) {
    if (this.estado() !== 'normal') return;
    if (this.toque.abajo(e)) this.presionado.set(true);
  }

  protected alMover(e: PointerEvent) {
    if (!this.toque.mover(e)) this.presionado.set(false);
  }

  /** Dispara al soltar, solo si fue un toque (sin arrastre de más de 10 px ni scroll). */
  protected alSoltar(e: PointerEvent) {
    const fueToque = this.toque.arriba(e);
    this.presionado.set(false);
    if (fueToque && this.estado() === 'normal') this.pulsar.emit();
  }

  protected soltar() {
    this.toque.cancelar();
    this.presionado.set(false);
  }

  ngOnDestroy(): void {
    this.toque.cancelar();
  }

  /** Solo el click de teclado (detail 0): el de puntero ya se atendió en pointerup. */
  protected alClick(e: MouseEvent) {
    if (e.detail === 0 && this.estado() === 'normal') this.pulsar.emit();
  }
}
