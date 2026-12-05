import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Equipo } from '../../core/contratos';
import { TEXTOS } from '../../core/textos';
import { BotonStaff } from '../../shared/ui/boton-staff';
import { AccionesStaff } from './acciones-staff';
import { PieStaff } from './pie-staff';

/** P-STF-12 Fin de ronda: confirmar a quién va el banco (pide confirmación), revelar restantes y seguir. */
@Component({
  selector: 'app-fin-ronda-staff',
  imports: [BotonStaff, PieStaff],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let c = a.comun()!;
    <p class="fase c-subtitulo">{{ a.puede('ConfirmarReparto') ? t.finDeRonda : t.repartoConfirmado }}</p>
    <div class="banco">
      <p class="c-cuerpo-grande">{{ banco }} · {{ bancoBase() }} ×{{ c.ronda?.multiplicador ?? 1 }}</p>
      <p class="cifra">{{ c.banco }}</p>
    </div>

    @if (a.puede('ConfirmarReparto')) {
      @if (porConfirmar(); as e) {
        <div class="confirmar" role="alertdialog" aria-labelledby="confirmar-titulo">
          <p id="confirmar-titulo" class="c-subtitulo">{{ t.confirmarReparto(c.banco, a.nombre(e)) }}</p>
          <app-boton-staff
            tipo="siguiente"
            [esperando]="a.esperando('ConfirmarReparto')"
            [deshabilitado]="a.deshabilitado('ConfirmarReparto')"
            (pulsar)="confirmar(e)"
            >{{ t.siDar }}</app-boton-staff
          >
          <app-boton-staff tipo="secundario" (pulsar)="porConfirmar.set(null)">{{ t.volver }}</app-boton-staff>
        </div>
      } @else {
        @for (e of equipos; track e) {
          <app-boton-staff
            [tipo]="e === 'A' ? 'equipo-a' : 'equipo-b'"
            [deshabilitado]="a.deshabilitado('ConfirmarReparto')"
            (pulsar)="porConfirmar.set(e)"
            >{{ t.darBanco(c.banco, nombreCorto(e)) }}
            <small class="c-cuerpo">{{ a.equipo(e).puntos }} → {{ a.equipo(e).puntos + c.banco }}</small></app-boton-staff
          >
        }
      }
    } @else {
      <div class="marcador">
        <p class="c-cuerpo-grande">{{ c.a.nombre }} <b>{{ c.a.puntos }}</b></p>
        <p class="c-cuerpo-grande">{{ c.b.nombre }} <b>{{ c.b.puntos }}</b></p>
      </div>
    }

    @if (sinRevelar() > 0 && a.puede('RevelarRestantes')) {
      <p class="nota c-cuerpo"><img src="/assets/iconos/ojo.svg" alt="" width="22" height="22" /> {{ t.quedanSinRevelar(sinRevelar()) }}</p>
    }
    @if (a.puede('RevelarRestantes')) {
      <app-boton-staff
        tipo="accion"
        icono="ojo"
        [esperando]="a.esperando('RevelarRestantes')"
        [deshabilitado]="a.deshabilitado('RevelarRestantes')"
        (pulsar)="a.enviar('RevelarRestantes', {})"
        >{{ t.revelarRestantes }}</app-boton-staff
      >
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
    @if (a.puede('ConfirmarReparto')) {
      <p class="c-nota nota">{{ t.siguienteAyuda }}</p>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 10px; }
    .fase { padding: 8px 14px; border-radius: var(--radius-lg); background: linear-gradient(90deg, #5b2fd6, #2a1b8c); font-size: 19px; text-align: center; }
    .banco {
      display: flex; flex-direction: column; align-items: center; padding: 12px; border-radius: 24px; color: var(--color-indigo-900);
      background: var(--efecto-oro); box-shadow: 0 0 24px rgb(255 198 46 / 50%);
    }
    .cifra { font: 400 110px/1.05 var(--fuente-titulo); }
    small { display: block; }
    .confirmar { display: flex; flex-direction: column; gap: 10px; padding: 14px; border: 3px solid var(--color-gold-500); border-radius: 18px; background: var(--color-navy-900); }
    .marcador { display: flex; justify-content: space-between; padding: 12px 14px; border-radius: 14px; background: var(--color-navy-800); }
    b { font: 400 28px/1 var(--fuente-titulo); color: var(--text-accent); }
    .nota { display: flex; align-items: center; justify-content: center; gap: 8px; color: var(--text-secondary); }
    .crece { flex: 1; }
  `,
})
export class FinRondaStaff {
  protected readonly a = inject(AccionesStaff);
  protected readonly t = TEXTOS.staff;
  protected readonly equipos: Equipo[] = ['A', 'B'];
  protected readonly banco = TEXTOS.tablero.banco;
  protected readonly porConfirmar = signal<Equipo | null>(null);
  protected readonly sinRevelar = computed(() => this.a.vista()?.casillas.filter((c) => !c.revelada).length ?? 0);
  protected readonly bancoBase = computed(() => {
    const c = this.a.comun()!;
    return Math.round(c.banco / (c.ronda?.multiplicador ?? 1));
  });

  protected async confirmar(equipo: Equipo) {
    await this.a.enviar('ConfirmarReparto', { equipo });
    this.porConfirmar.set(null);
  }

  protected nombreCorto(e: Equipo): string {
    return this.a.nombre(e).replace(/^(los|las|el|la)\s+/i, '').toUpperCase();
  }
}
