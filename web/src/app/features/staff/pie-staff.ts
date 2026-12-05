import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TEXTOS } from '../../core/textos';
import { BotonStaff } from '../../shared/ui/boton-staff';
import { AccionesStaff } from './acciones-staff';

/** Fila de abajo: lo propio de la pantalla, DESHACER (si se puede) y "…" (más acciones). */
@Component({
  selector: 'app-pie-staff',
  imports: [BotonStaff],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="propio"><ng-content /></div>
    @if (a.puede('Deshacer')) {
      <app-boton-staff
        class="deshacer"
        tipo="accion"
        icono="deshacer"
        [esperando]="a.esperando('Deshacer')"
        [deshabilitado]="a.deshabilitado('Deshacer')"
        (pulsar)="a.enviar('Deshacer', {})"
        >{{ t.deshacer }}</app-boton-staff
      >
    }
    <app-boton-staff class="mas" tipo="secundario" icono="mas" [etiqueta]="t.masAcciones" (pulsar)="a.masAbierto.set(true)" />
  `,
  styles: `
    :host { display: flex; align-items: stretch; gap: 12px; }
    .propio { display: flex; flex: 1; gap: 12px; min-width: 0; }
    .propio:empty { display: none; }
    .deshacer { flex: 1; }
    .mas { flex: none; width: 64px; }
  `,
})
export class PieStaff {
  protected readonly a = inject(AccionesStaff);
  protected readonly t = TEXTOS.staff;
}
