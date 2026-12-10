import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { VistaTablero } from '../../../core/contratos';
import { TEXTOS } from '../../../core/textos';
import { AvatarEquipo } from '../../../shared/ui/avatar-equipo';
import { Foquitos } from '../../../shared/ui/foquitos';
import { Logo } from '../../../shared/ui/logo';

/** P-TAB-06 Presentación de equipos (fase Preparando). */
@Component({
  selector: 'app-presentacion-tablero',
  imports: [AvatarEquipo, Foquitos, Logo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-foquitos />
    <app-logo version="placa" />
    <p class="titulo">{{ t.bienvenidos }}</p>
    <div class="equipos">
      <div class="equipo a">
        <app-avatar-equipo class="avatar" [equipo]="vista().comun.a" lado="A" [tamano]="280" />
        <p class="nombre">{{ vista().comun.a.nombre }}</p>
        <p class="capitan">{{ vista().comun.a.jugadorEnTurno }}</p>
      </div>
      <span class="vs">{{ t.vs }}</span>
      <div class="equipo b">
        <app-avatar-equipo class="avatar" [equipo]="vista().comun.b" lado="B" [tamano]="280" />
        <p class="nombre">{{ vista().comun.b.nombre }}</p>
        <p class="capitan">{{ vista().comun.b.jugadorEnTurno }}</p>
      </div>
    </div>
    <p class="nota">{{ t.capitanes }}</p>
  `,
  styles: `
    :host { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 40px; }
    .titulo { font: 400 150px/1.1 var(--fuente-titulo); color: #fff; }
    .equipos { display: flex; align-items: center; gap: 40px; }
    .equipo {
      display: flex; flex-direction: column; align-items: center; gap: 6px; width: 640px; padding: 26px 30px;
      border: 3px solid #fff; border-radius: 24px; box-shadow: 0 6px 0 #000; color: #fff;
    }
    .equipo { position: relative; }
    /* Avatar asomado sobre la esquina exterior de la tarjeta: arriba-izquierda del A, arriba-derecha del B. */
    .avatar { position: absolute; top: -250px; }
    .a .avatar { left: -120px; }
    .b .avatar { right: -120px; }
    .a { background: var(--efecto-equipo-a); }
    .b { background: var(--efecto-equipo-b); }
    .nombre { font: 400 76px/1.15 var(--fuente-titulo); text-transform: uppercase; }
    .capitan { font: 600 32px/1.3 var(--fuente-texto); }
    .vs {
      display: grid; place-items: center; width: 150px; height: 150px; border-radius: 50%;
      font: 400 70px/1 var(--fuente-titulo); color: var(--color-indigo-900); background: var(--efecto-oro);
      box-shadow: 0 6px 0 var(--efecto-oro-sombra);
    }
    .nota { font: 600 32px/1.3 var(--fuente-texto); color: var(--color-blue-200); }
  `,
})
export class PresentacionTablero {
  readonly vista = input.required<VistaTablero>();
  protected readonly t = TEXTOS.tablero;
}
