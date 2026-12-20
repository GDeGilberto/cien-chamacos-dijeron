import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Equipo } from '../../core/contratos';
import { Sesion } from '../../core/api-juego';
import { TEXTOS } from '../../core/textos';
import { BotonMantener } from '../../shared/ui/boton-mantener';
import { BotonStaff } from '../../shared/ui/boton-staff';
import { CuentaNoMolestar } from '../../shared/ui/cuenta-no-molestar';
import { Dialogo } from '../../shared/ui/dialogo';
import { AccionesStaff } from './acciones-staff';

type Vista = 'menu' | 'ajustar' | 'terminar';

/** P-STF-20 Más acciones (hoja inferior), ajuste de marcador y P-STF-21 Terminar partida. */
@Component({
  selector: 'app-hoja-acciones',
  imports: [FormsModule, BotonStaff, BotonMantener, CuentaNoMolestar, Dialogo, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './hoja-acciones.html',
  styleUrl: './hoja-acciones.scss',
})
export class HojaAcciones {
  protected readonly a = inject(AccionesStaff);
  protected readonly t = TEXTOS.staff;
  protected readonly tco = TEXTOS.conectar;
  protected readonly ti = TEXTOS.invitar;
  protected readonly puedeInvitar = !inject(Sesion).deSala();
  protected readonly vista = signal<Vista>('menu');
  protected readonly equipoAjuste = signal<Equipo>('A');
  protected readonly puntosAjuste = signal<number | null>(null);
  protected readonly motivoAjuste = signal('');
  protected readonly ajusteValido = computed(() => !!this.puntosAjuste() && !!this.motivoAjuste().trim());
  /** Lo dice la vista (`comun.modoManual`): la pantalla no lleva su propio estado. */
  protected readonly modoManual = this.a.modoManual;

  protected cerrar() {
    this.vista.set('menu');
    this.a.masAbierto.set(false);
  }

  protected invitar() {
    this.cerrar();
    this.a.invitando.set(true);
  }

  protected async enviarYcerrar(p: Promise<unknown> | null) {
    const r = (await p) as { aceptado?: boolean } | null;
    if (r?.aceptado) this.cerrar();
  }

  protected cambiarVolumenMusica(e: Event) {
    void this.a.ajustarAudio({ volumenMusica: Number((e.target as HTMLInputElement).value) });
  }

  protected cambiarVolumen(e: Event) {
    void this.a.ajustarAudio({ volumen: Number((e.target as HTMLInputElement).value) });
  }

  protected alternarNoMolestar() {
    void this.a.alternarNoMolestar();
  }

  protected alternarManual() {
    void this.a.alternarManual();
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
