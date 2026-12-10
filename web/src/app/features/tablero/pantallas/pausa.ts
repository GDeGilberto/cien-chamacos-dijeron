import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { EquipoVista, TipoPausa } from '../../../core/contratos';
import { AvatarEquipo } from '../../../shared/ui/avatar-equipo';
import { TEXTOS } from '../../../core/textos';

/** P-TAB-25 Pausa y P-TAB-29 Staff reconectando: velo negro al 70 % sobre el tablero. */
@Component({
  selector: 'app-pausa-tablero',
  imports: [AvatarEquipo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'status' },
  template: `
    @if (equipos(); as e) {
      <app-avatar-equipo class="avatar izq" [equipo]="e.a" lado="A" [tamano]="340" />
      <app-avatar-equipo class="avatar der" [equipo]="e.b" lado="B" [tamano]="340" />
    }
    <p class="titulo">{{ t.pausa }}</p>
    <p class="detalle">{{ tipo() === 'Operativa' ? t.pausaOperativa : t.pausaSistema }}</p>
  `,
  styles: `
    :host {
      position: absolute; inset: 0; z-index: 15; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px;
      background: rgb(0 0 0 / var(--opacity-pausa-velo)); animation: velo var(--motion-base) ease-out both;
    }
    .titulo { font: 400 300px/1 var(--fuente-titulo); color: var(--color-gold-500); }
    .avatar { position: absolute; top: 370px; }
    .izq { left: 110px; }
    .der { right: 110px; }
    .detalle { font: 700 44px/1.2 var(--fuente-texto); color: #fff; }
    @keyframes velo { from { opacity: 0; } }
  `,
})
export class PausaTablero {
  readonly tipo = input.required<TipoPausa>();
  /** Los dos equipos, para dibujar sus avatares dormidos a cada lado del texto. */
  readonly equipos = input<{ a: EquipoVista; b: EquipoVista } | null>(null);
  protected readonly t = TEXTOS.tablero;
}
