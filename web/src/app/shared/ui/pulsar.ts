import { Directive, OnDestroy, output } from '@angular/core';
import { DetectorDeToque } from './toque';

/**
 * Dispara al soltar si el dedo no se movió más de 10 px (no al hacer scroll sobre la lista),
 * y con el click de teclado (Enter/Espacio, `detail === 0`).
 */
@Directive({
  selector: '[appPulsar]',
  host: {
    '(pointerdown)': 'abajo($event)',
    '(pointermove)': 'toque.mover($event)',
    '(pointerup)': 'arriba($event)',
    '(pointercancel)': 'toque.cancelar()',
    '(click)': 'click($event)',
  },
})
export class Pulsar implements OnDestroy {
  readonly appPulsar = output<void>();
  protected readonly toque = new DetectorDeToque();

  protected abajo(e: PointerEvent) {
    if ((e.currentTarget as HTMLButtonElement).disabled) return;
    this.toque.abajo(e);
  }

  protected arriba(e: PointerEvent) {
    if ((e.currentTarget as HTMLButtonElement).disabled) return void this.toque.cancelar();
    if (this.toque.arriba(e)) this.appPulsar.emit();
  }

  protected click(e: MouseEvent) {
    if (e.detail === 0) this.appPulsar.emit();
  }

  ngOnDestroy(): void {
    this.toque.cancelar();
  }
}
