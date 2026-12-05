import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CasillaVista, rival } from '../../core/contratos';
import { TEXTOS } from '../../core/textos';
import { BotonStaff } from '../../shared/ui/boton-staff';
import { ContadorX } from '../../shared/ui/contador-x';
import { Reloj } from '../../shared/ui/reloj';
import { AccionesStaff } from './acciones-staff';
import { CabeceraStaff } from './cabecera-staff';
import { ListaRespuestas } from './lista-respuestas';
import { PieStaff } from './pie-staff';

/** P-STF-08 Ronda en juego, P-STF-10 con 2 X y P-STF-11 Robo. */
@Component({
  selector: 'app-ronda-staff',
  imports: [BotonStaff, ContadorX, Reloj, CabeceraStaff, ListaRespuestas, PieStaff],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ronda-staff.html',
  styleUrl: './ronda-staff.scss',
})
export class RondaStaff {
  protected readonly a = inject(AccionesStaff);
  protected readonly t = TEXTOS.staff;
  protected readonly elegido = signal<number | null>(null);
  /** En el robo, "ACIERTO" solo resalta la lista: el acierto se registra tocando la respuesta. */
  protected readonly marcandoAcierto = signal(false);

  protected readonly robo = computed(() => this.a.comun()?.fase === 'Robo');
  protected readonly enControl = computed(() => {
    const c = this.a.comun()!;
    return c.a.enControl ? 'A' : 'B';
  });
  protected readonly ladron = computed(() => rival(this.enControl()));
  protected readonly jugador = computed(() => {
    const e = this.robo() ? this.ladron() : this.enControl();
    return this.a.equipo(e).jugadorEnTurno ?? this.a.nombre(e);
  });
  protected readonly bancoBase = computed(() => {
    const c = this.a.comun()!;
    return Math.round(c.banco / (c.ronda?.multiplicador ?? 1));
  });

  /** Un segundo toque mientras el primero espera no borra el indicador del primero. */
  protected async elegir(c: CasillaVista) {
    if (this.a.pendiente()) return;
    this.elegido.set(c.numero);
    if (this.robo()) {
      if (c.revelada) await this.a.enviar('RepetidaRobo', {});
      else await this.a.enviar('ResponderRobo', { numero: c.numero });
    } else if (c.revelada) {
      await this.a.enviar('MarcarRepetida', {});
    } else {
      await this.a.enviar('Revelar', { numero: c.numero });
    }
    this.elegido.set(null);
    this.marcandoAcierto.set(false);
  }

  protected nombreCorto(nombre: string): string {
    return nombre.replace(/^(los|las|el|la)\s+/i, '').toUpperCase();
  }
}
