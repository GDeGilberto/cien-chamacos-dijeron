import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CasillaVista, Equipo, rival } from '../../core/contratos';
import { TEXTOS } from '../../core/textos';
import { BotonMantener } from '../../shared/ui/boton-mantener';
import { BotonStaff } from '../../shared/ui/boton-staff';
import { etiquetaDeCiclo } from '../../shared/ui/intentos';
import { Reloj } from '../../shared/ui/reloj';
import { AccionesStaff } from './acciones-staff';
import { CabeceraStaff } from './cabecera-staff';
import { ListaRespuestas } from './lista-respuestas';
import { PieStaff } from './pie-staff';

export type PasoCaraStaff = 'boton' | 'responde' | 'sorteo';

/**
 * Cara a cara y desempate en el celular del staff: P-STF-03 (¿quién fue primero?), P-STF-04 (registrar respuesta),
 * P-STF-54 y 55 (muerte súbita), P-STF-13/14 (desempate). El paso se deduce de `comandosPermitidos`.
 */
@Component({
  selector: 'app-cara-staff',
  imports: [BotonStaff, BotonMantener, Reloj, CabeceraStaff, ListaRespuestas, PieStaff],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cara-staff.html',
  styleUrl: './cara-staff.scss',
})
export class CaraStaff {
  protected readonly a = inject(AccionesStaff);
  protected readonly t = TEXTOS.staff;
  protected readonly elegido = signal<number | null>(null);

  protected readonly desempate = computed(() => this.a.comun()?.fase === 'Desempate');
  protected readonly ciclo = computed(() => etiquetaDeCiclo(this.a.comun()));
  protected readonly paso = computed<PasoCaraStaff>(() => {
    if (this.a.vista()?.cambioPreguntaPendiente) return 'responde'; // R-CAC-15: la pantalla de fondo es la muerte súbita
    if (this.a.puede('ResponderCara')) return 'responde';
    if (this.a.puede('MarcarPrimero')) return 'boton';
    if (this.a.puede('LanzarMoneda')) return 'sorteo';
    return 'boton';
  });
  /** `RepetidaCara` solo se permite cuando contesta el rival. */
  protected readonly contestaRival = computed(() => this.a.puede('RepetidaCara'));
  /** R-CAC-13: alternan sin pausa; la vista dice a quién le toca. */
  protected readonly muerteSubita = computed(() => this.a.comun()?.muerteSubita ?? null);
  protected readonly responde = computed<Equipo | null>(() => {
    const ms = this.muerteSubita();
    if (ms) return ms.habla;
    const c = this.a.comun();
    const p = c?.primeroEnCara ?? null;
    // Ya hubo un intento en el duelo (acierto o «No está»): le toca al rival, aunque `RepetidaCara` no esté permitida.
    return p && (this.contestaRival() || (c?.intentos.length ?? 0) > 0) ? rival(p) : p;
  });
  protected readonly jugador = computed(() => {
    const e = this.responde();
    return e ? (this.a.equipo(e).jugadorEnTurno ?? this.a.nombre(e)) : '';
  });

  protected readonly marcado = signal<Equipo | null>(null);

  /** Un segundo toque mientras el primero espera no borra el indicador del primero. */
  protected async elegir(c: CasillaVista) {
    if (this.a.pendiente()) return;
    this.elegido.set(c.numero);
    if (c.revelada) await this.a.enviar('RepetidaCara', {});
    else await this.a.enviar('ResponderCara', { numero: c.numero });
    this.elegido.set(null);
  }

  protected noEsta() {
    if (this.a.pendiente()) return;
    void this.a.enviar('ResponderCara', { numero: null });
  }

  protected async marcar(equipo: Equipo) {
    if (this.a.pendiente()) return;
    this.marcado.set(equipo);
    await this.a.enviar('MarcarPrimero', { equipo });
    this.marcado.set(null);
  }
}
