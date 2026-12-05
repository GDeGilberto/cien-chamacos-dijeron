import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Equipo, VistaTablero } from '../../../core/contratos';
import { TEXTOS } from '../../../core/textos';
import { Foquitos } from '../../../shared/ui/foquitos';

/**
 * P-TAB-18 Fin de ronda. Antes de que el staff confirme el reparto se ve el banco;
 * al confirmar, el marcador cambia y se anuncia quién se lo llevó. Las que se revelan al cerrar valen 0 (R-BAN-03).
 */
@Component({
  selector: 'app-fin-ronda-tablero',
  imports: [Foquitos],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-foquitos />
    @if (ganadorBanco(); as g) {
      <p class="titulo">{{ t.seLlevan(g.nombre.toUpperCase(), g.puntos) }}</p>
    } @else {
      <p class="titulo">{{ t.finDeRonda }} · {{ t.banco }} {{ comun().banco }}</p>
    }
    @if (noSalieron().length) {
      <ul class="chips">
        @for (c of noSalieron(); track c.numero) {
          <li>{{ c.texto }}</li>
        }
      </ul>
      <p class="nota">{{ t.noSalieron }}</p>
    }
    <div class="marcador">
      <div class="equipo a" [class.gana]="ganadorBanco()?.equipo === 'A'">
        <p class="nombre">{{ comun().a.nombre }}</p>
        <p class="cifra">{{ comun().a.puntos }}</p>
      </div>
      @if (ganadorBanco(); as g) {
        <p class="mas">+{{ g.puntos }}</p>
      }
      <div class="equipo b" [class.gana]="ganadorBanco()?.equipo === 'B'">
        <p class="nombre">{{ comun().b.nombre }}</p>
        <p class="cifra">{{ comun().b.puntos }}</p>
      </div>
    </div>
  `,
  styles: `
    :host { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 30px; }
    .titulo { font: 400 100px/1.1 var(--fuente-titulo); background: var(--efecto-oro); -webkit-background-clip: text; background-clip: text; color: transparent; text-align: center; }
    .chips { display: flex; flex-wrap: wrap; justify-content: center; gap: 14px; max-width: 1600px; margin: 0; padding: 0; list-style: none; }
    .chips li { padding: 6px 20px; border-radius: 12px; background: var(--color-blue-700); font: 400 40px/1.2 var(--fuente-titulo); color: var(--color-blue-200); }
    .nota { font: 600 28px/1.2 var(--fuente-texto); color: var(--color-blue-200); }
    .marcador { display: flex; align-items: center; gap: 40px; margin-top: 20px; }
    .equipo {
      display: flex; flex-direction: column; align-items: center; width: 460px; padding: 20px; border: 3px solid #fff; border-radius: 24px;
      box-shadow: 0 6px 0 var(--efecto-casilla-sombra); color: #fff;
    }
    .a { background: var(--efecto-equipo-a); }
    .b { background: var(--efecto-equipo-b); }
    .gana { border: 6px solid var(--color-green-500); }
    .nombre { font: 400 44px/1.2 var(--fuente-titulo); text-transform: uppercase; }
    .cifra { font: 400 150px/1.1 var(--fuente-titulo); }
    .mas { font: 400 80px/1 var(--fuente-titulo); color: var(--color-green-500); }
  `,
})
export class FinRondaTablero {
  readonly vista = input.required<VistaTablero>();
  readonly marcadorAlCerrar = input<Record<Equipo, number> | null>(null);
  protected readonly t = TEXTOS.tablero;
  protected readonly comun = computed(() => this.vista().comun);
  protected readonly noSalieron = computed(() => this.vista().casillas.filter((c) => !c.revelada && c.texto !== null));
  protected readonly ganadorBanco = computed(() => {
    const antes = this.marcadorAlCerrar();
    if (!antes) return null;
    const c = this.comun();
    const da = c.a.puntos - antes.A;
    const db = c.b.puntos - antes.B;
    if (da > 0) return { equipo: 'A' as const, nombre: c.a.nombre, puntos: da };
    if (db > 0) return { equipo: 'B' as const, nombre: c.b.nombre, puntos: db };
    return null;
  });
}
