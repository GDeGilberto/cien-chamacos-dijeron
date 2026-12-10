import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { VistaTablero } from '../../../core/contratos';
import { TEXTOS } from '../../../core/textos';
import { AvatarEquipo } from '../../../shared/ui/avatar-equipo';
import { Foquitos } from '../../../shared/ui/foquitos';

/** P-TAB-19 Desempate: "¡EMPATE!" antes de que alguien gane el botón (y el sorteo con moneda). */
@Component({
  selector: 'app-empate-tablero',
  imports: [AvatarEquipo, Foquitos],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-foquitos />
    <p class="titulo">{{ t.empate }}</p>
    <div class="marcador">
      <app-avatar-equipo [equipo]="comun().a" lado="A" [tamano]="320" />
      <div class="equipo a"><p class="nombre">{{ comun().a.nombre }}</p><p class="cifra">{{ comun().a.puntos }}</p></div>
      <span class="vs">{{ t.vs }}</span>
      <div class="equipo b"><p class="nombre">{{ comun().b.nombre }}</p><p class="cifra">{{ comun().b.puntos }}</p></div>
      <app-avatar-equipo [equipo]="comun().b" lado="B" [tamano]="320" />
    </div>
    <p class="placa">{{ t.desempateDetalle }}</p>
    <p class="nota">{{ t.desempateRegla }}</p>
  `,
  styles: `
    :host { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 30px; }
    .titulo { font: 400 200px/1 var(--fuente-titulo); background: var(--efecto-oro); -webkit-background-clip: text; background-clip: text; color: transparent; }
    .marcador { display: flex; align-items: center; gap: 30px; }
    .equipo { display: flex; flex-direction: column; align-items: center; width: 450px; padding: 20px; border: 3px solid #fff; border-radius: 24px; color: #fff; }
    .a { background: var(--efecto-equipo-a); }
    .b { background: var(--efecto-equipo-b); }
    .nombre { font: 400 44px/1.2 var(--fuente-titulo); text-transform: uppercase; }
    .cifra { font: 400 150px/1.1 var(--fuente-titulo); }
    .vs { font: 400 64px/1 var(--fuente-titulo); color: var(--color-blue-200); }
    .placa { padding: 14px 40px; border: 4px solid var(--color-gold-500); border-radius: 16px; background: var(--color-indigo-800); font: 400 48px/1.2 var(--fuente-titulo); }
    .nota { font: 600 30px/1.3 var(--fuente-texto); color: var(--color-blue-200); }
  `,
})
export class EmpateTablero {
  readonly vista = input.required<VistaTablero>();
  protected readonly t = TEXTOS.tablero;
  protected readonly comun = computed(() => this.vista().comun);
}
