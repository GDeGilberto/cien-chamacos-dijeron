import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { TEXTOS } from '../../core/textos';
import { BotonStaff } from '../../shared/ui/boton-staff';
import { AccionesStaff } from './acciones-staff';

/** P-STF-15 Ganador (y partida terminada a la mitad). */
@Component({
  selector: 'app-final-staff',
  imports: [BotonStaff],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let c = a.comun()!;
    @if (ganador(); as g) {
      <h1 class="c-titulo">{{ t.ganan(g.nombre.toUpperCase()) }}</h1>
    } @else {
      <h1 class="c-titulo">{{ t.abandonada }}</h1>
      <p class="c-cuerpo detalle">{{ t.abandonadaDetalle }}</p>
    }
    <div class="marcador">
      <div class="equipo a" [class.gana]="c.ganador === 'A'">
        <p class="c-rotulo">{{ c.a.nombre }}</p>
        <p class="cifra">{{ c.a.puntos }}</p>
        @if (c.ganador === 'A') {
          <p class="c-rotulo dorado">{{ t.ganadores }}</p>
        }
      </div>
      <div class="equipo b" [class.gana]="c.ganador === 'B'">
        <p class="c-rotulo">{{ c.b.nombre }}</p>
        <p class="cifra">{{ c.b.puntos }}</p>
        @if (c.ganador === 'B') {
          <p class="c-rotulo dorado">{{ t.ganadores }}</p>
        }
      </div>
    </div>
    <app-boton-staff tipo="siguiente" (pulsar)="nuevaPartida.emit()">{{ t.otraPartida }}</app-boton-staff>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 14px; }
    h1 { color: var(--text-accent); }
    .detalle { color: var(--text-secondary); }
    .marcador { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .equipo { display: flex; flex-direction: column; align-items: center; padding: 14px 8px; border-radius: 14px; }
    .a { background: var(--efecto-equipo-a); }
    .b { background: var(--efecto-equipo-b); }
    .gana { border: 4px solid var(--color-gold-500); }
    .cifra { font: 400 64px/1.1 var(--fuente-titulo); }
    .dorado { color: var(--color-gold-300); }
  `,
})
export class FinalStaff {
  protected readonly a = inject(AccionesStaff);
  protected readonly t = TEXTOS.staff;
  readonly nuevaPartida = output<void>();
  protected readonly ganador = computed(() => {
    const c = this.a.comun();
    return c?.ganador ? (c.ganador === 'A' ? c.a : c.b) : null;
  });
}
