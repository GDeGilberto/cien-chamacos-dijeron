import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Equipo } from '../../core/contratos';
import { TEXTOS } from '../../core/textos';
import { BotonMantener } from '../../shared/ui/boton-mantener';
import { BotonStaff } from '../../shared/ui/boton-staff';
import { Dialogo } from '../../shared/ui/dialogo';
import { AccionesStaff } from './acciones-staff';

type Vista = 'menu' | 'ajustar' | 'terminar';

/** P-STF-20 Más acciones (hoja inferior), ajuste de marcador y P-STF-21 Terminar partida. */
@Component({
  selector: 'app-hoja-acciones',
  imports: [FormsModule, BotonStaff, BotonMantener, Dialogo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './hoja-acciones.html',
  styleUrl: './hoja-acciones.scss',
})
export class HojaAcciones {
  protected readonly a = inject(AccionesStaff);
  protected readonly t = TEXTOS.staff;
  protected readonly vista = signal<Vista>('menu');
  protected readonly equipoAjuste = signal<Equipo>('A');
  protected readonly puntosAjuste = signal<number | null>(null);
  protected readonly motivoAjuste = signal('');
  protected readonly ajusteValido = computed(() => !!this.puntosAjuste() && !!this.motivoAjuste().trim());
  /** Sin campo de modo manual en la vista: se recuerda lo último que se mandó. */
  protected readonly modoManual = signal(false);

  protected cerrar() {
    this.vista.set('menu');
    this.a.masAbierto.set(false);
  }

  protected async enviarYcerrar(p: Promise<unknown> | null) {
    const r = (await p) as { aceptado?: boolean } | null;
    if (r?.aceptado) this.cerrar();
  }

  protected async alternarManual() {
    const activo = !this.modoManual();
    const r = await this.a.enviar('CambiarModoManual', { activo });
    if (r?.aceptado) this.modoManual.set(activo);
  }

  protected ajustar() {
    if (!this.ajusteValido()) return;
    void this.enviarYcerrar(
      this.a.enviar('AjustarMarcador', {
        equipo: this.equipoAjuste(),
        puntos: Number(this.puntosAjuste()),
        motivo: this.motivoAjuste().trim(),
      }),
    );
  }
}
