import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Equipo, VistaTablero } from '../../../core/contratos';
import { TEXTOS } from '../../../core/textos';
import { Foquitos } from '../../../shared/ui/foquitos';
import { Marcador } from '../../../shared/ui/marcador';
import { RejillaRespuestas } from './rejilla-respuestas';

/**
 * P-TAB-18 Fin de ronda. Antes de que el staff confirme el reparto se ve el banco;
 * al confirmar, el marcador cambia y se anuncia quién se lo llevó. Se ve el tablero completo: las reveladas
 * normales y las que faltaron (apagadas, sin etiqueta), que el servidor manda con texto y 0 puntos al cerrar (R-BAN-03).
 */
@Component({
  selector: 'app-fin-ronda-tablero',
  imports: [Foquitos, Marcador, RejillaRespuestas],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-foquitos />
    @if (ganadorBanco(); as g) {
      <p class="titulo">{{ t.seLlevan(g.nombre.toUpperCase(), g.puntos) }}</p>
    } @else {
      <p class="titulo">{{ t.finDeRonda }} · {{ t.banco }} {{ comun().banco }}</p>
    }
    <app-rejilla-respuestas [casillas]="vista().casillas" [compacta]="true" [faltantes]="true" [animar]="false" />
    <div class="marcador">
      <app-marcador class="equipo" [equipo]="comun().a" lado="A" [atenuado]="ganadorBanco()?.equipo === 'B'" />
      @if (ganadorBanco(); as g) {
        <p class="mas">+{{ g.puntos }}</p>
      }
      <app-marcador class="equipo" [equipo]="comun().b" lado="B" [atenuado]="ganadorBanco()?.equipo === 'A'" />
    </div>
  `,
  styles: `
    :host { position: absolute; inset: 0; display: flex; flex-direction: column; gap: 18px; padding: 36px 56px 32px; }
    .titulo { flex: none; font: 400 76px/1.2 var(--fuente-titulo); background: var(--efecto-oro); -webkit-background-clip: text; background-clip: text; color: transparent; text-align: center; }
    .marcador { display: flex; flex: none; align-items: center; gap: 24px; }
    .equipo { flex: 1; }
    .mas { font: 400 80px/1 var(--fuente-titulo); color: var(--color-green-500); }
  `,
})
export class FinRondaTablero {
  readonly vista = input.required<VistaTablero>();
  readonly marcadorAlCerrar = input<Record<Equipo, number> | null>(null);
  protected readonly t = TEXTOS.tablero;
  protected readonly comun = computed(() => this.vista().comun);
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