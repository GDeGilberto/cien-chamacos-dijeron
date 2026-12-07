import { ChangeDetectionStrategy, Component, computed, inject, OnDestroy, signal } from '@angular/core';
import { Equipo, rival } from '../../core/contratos';
import { TEXTOS } from '../../core/textos';
import { BotonStaff } from '../../shared/ui/boton-staff';
import { AccionesStaff } from './acciones-staff';
import { PieStaff } from './pie-staff';

/** Tiempo que dura "armado" el botón de corregir antes de volver a su texto normal. */
export const ARMADO_MS = 4000;

/**
 * P-STF-12 Fin de ronda: el servidor ya repartió el banco (R-BAN-02). Muestra a quién se dio y deja corregirlo
 * (dos toques, es reversible) mientras el servidor lo permita; luego SIGUIENTE.
 */
@Component({
  selector: 'app-fin-ronda-staff',
  imports: [BotonStaff, PieStaff],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let c = a.comun()!;
    <p class="fase c-subtitulo">{{ t.repartoHecho }}</p>
    <div class="banco">
      <p class="c-cuerpo-grande">{{ banco }} · {{ bancoBase() }} ×{{ c.ronda?.multiplicador ?? 1 }}</p>
      <p class="cifra">{{ c.banco }}</p>
    </div>
    @if (beneficiario(); as b) {
      <p class="dado c-subtitulo">{{ t.repartoHechoA(c.banco, a.nombre(b)) }}</p>
    }
    <div class="marcador">
      <p class="c-cuerpo-grande">{{ c.a.nombre }} <b>{{ c.a.puntos }}</b></p>
      <p class="c-cuerpo-grande">{{ c.b.nombre }} <b>{{ c.b.puntos }}</b></p>
    </div>

    @if (otro(); as e) {
      @if (a.puede('ConfirmarReparto')) {
        <app-boton-staff
          tipo="secundario"
          [esperando]="a.esperando('ConfirmarReparto')"
          [deshabilitado]="a.deshabilitado('ConfirmarReparto')"
          (pulsar)="corregir(e)"
          >{{ armado() ? t.corregirConfirmar(c.banco, nombreCorto(e)) : t.corregirA(nombreCorto(e)) }}</app-boton-staff
        >
      }
    }
    <app-pie-staff>
      @if (a.puede('SiguienteRonda')) {
        <app-boton-staff
          class="crece"
          tipo="siguiente"
          [esperando]="a.esperando('SiguienteRonda')"
          [deshabilitado]="a.deshabilitado('SiguienteRonda')"
          (pulsar)="a.enviar('SiguienteRonda', {})"
          >{{ t.siguiente }}</app-boton-staff
        >
      }
    </app-pie-staff>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 10px; }
    .fase { padding: 8px 14px; border-radius: var(--radius-lg); background: linear-gradient(90deg, #5b2fd6, #2a1b8c); font-size: 19px; text-align: center; }
    .banco {
      display: flex; flex-direction: column; align-items: center; padding: 12px; border-radius: 24px; color: var(--color-indigo-900);
      background: var(--efecto-oro); box-shadow: 0 0 24px rgb(255 198 46 / 50%);
    }
    .cifra { font: 400 110px/1.05 var(--fuente-titulo); }
    .dado { text-align: center; color: var(--text-accent); }
    .marcador { display: flex; justify-content: space-between; padding: 12px 14px; border-radius: 14px; background: var(--color-navy-800); }
    b { font: 400 28px/1 var(--fuente-titulo); color: var(--text-accent); }
    .crece { flex: 1; }
  `,
})
export class FinRondaStaff implements OnDestroy {
  protected readonly a = inject(AccionesStaff);
  protected readonly t = TEXTOS.staff;
  protected readonly banco = TEXTOS.tablero.banco;
  /** Primer toque dado: el siguiente toque corrige de verdad. */
  protected readonly armado = signal(false);
  private temporizador: ReturnType<typeof setTimeout> | null = null;

  /** A quién repartió el servidor el banco; lo dice la vista. */
  protected readonly beneficiario = computed<Equipo | null>(() => this.a.vista()?.beneficiario ?? null);
  /** El equipo al que se podría corregir: el otro. */
  protected readonly otro = computed<Equipo | null>(() => {
    const b = this.beneficiario();
    return b ? rival(b) : null;
  });
  protected readonly bancoBase = computed(() => {
    const c = this.a.comun()!;
    return Math.round(c.banco / (c.ronda?.multiplicador ?? 1));
  });

  ngOnDestroy() {
    this.desarmar();
  }

  protected async corregir(equipo: Equipo) {
    if (!this.armado()) {
      this.armado.set(true);
      this.temporizador = setTimeout(() => this.armado.set(false), ARMADO_MS);
      return;
    }
    this.desarmar();
    await this.a.enviar('ConfirmarReparto', { equipo });
  }

  protected nombreCorto(e: Equipo): string {
    return this.a.nombre(e).replace(/^(los|las|el|la)\s+/i, '').toUpperCase();
  }

  private desarmar() {
    if (this.temporizador) clearTimeout(this.temporizador);
    this.temporizador = null;
    this.armado.set(false);
  }
}
