import { Directive, output } from '@angular/core';

/**
 * Dispara en `pointerdown` (botón principal) y en el click de teclado (Enter/Espacio, `detail === 0`).
 * El staff necesita respuesta inmediata al tocar; el click normal llega tarde en celular.
 */
@Directive({
  selector: '[appPulsar]',
  host: { '(pointerdown)': 'abajo($event)', '(click)': 'click($event)' },
})
export class Pulsar {
  readonly appPulsar = output<void>();

  protected abajo(e: PointerEvent) {
    if (e.button !== 0 || (e.currentTarget as HTMLButtonElement).disabled) return;
    this.appPulsar.emit();
  }

  protected click(e: MouseEvent) {
    if (e.detail === 0) this.appPulsar.emit();
  }
}
