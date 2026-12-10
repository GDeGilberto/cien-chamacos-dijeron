import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { EquipoVista, FalloVista } from '../../../core/contratos';
import { TEXTOS } from '../../../core/textos';
import { ContadorX } from '../../../shared/ui/contador-x';
import { AvatarEquipo } from '../../../shared/ui/avatar-equipo';

/**
 * X grande para un fallo que no pasa por el contador de X del turno: "No está" en el cara a cara y robo fallado (D-39).
 * Se pinta encima de cualquier pantalla (en el robo la fase ya es FinRonda cuando llega). Misma presencia que la X
 * de la ronda (P-TAB-16): fondo rojo, X gigante con golpe, mascota y el equipo que falló.
 */
@Component({
  selector: 'app-fallo-tablero',
  imports: [AvatarEquipo, ContadorX],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'alert', '[attr.data-tipo]': 'fallo().tipo', '[attr.data-fallo]': 'fallo().id' },
  template: `
    <div class="xs" aria-hidden="true"><span>X</span></div>
    @if (equipos(); as e) {
      <app-avatar-equipo class="avatar izq" [equipo]="e.a" lado="A" [tamano]="300" [estado]="fallo().equipo === 'A' ? 'ay' : 'espera'" />
      <app-avatar-equipo class="avatar der" [equipo]="e.b" lado="B" [tamano]="300" [estado]="fallo().equipo === 'B' ? 'ay' : 'espera'" />
    }
    <p class="titulo">{{ titulo() }} · {{ equipo() }}</p>
    @if (fallo().tipo === 'Robo') {
      <div class="pie">
        <app-contador-x [xs]="3" />
        <span>{{ t.roboFalloDetalle }}</span>
      </div>
    }
  `,
  styles: `
    :host {
      position: absolute; inset: 0; z-index: 15; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 24px;
      padding-bottom: 70px; background: radial-gradient(ellipse at center, #5a0a14 0%, #2a0510 60%, #14030a 100%);
      animation: aparece 200ms ease-out both;
    }
    .xs { position: absolute; top: 120px; display: flex; gap: 60px; font: 400 520px/1 var(--fuente-titulo); color: var(--color-red-500); text-shadow: 0 12px 0 #3a0008; }
    .xs span { animation: golpe var(--motion-x) cubic-bezier(0.2, 1.4, 0.4, 1) both; }
    .avatar { position: absolute; top: 570px; }
    .izq { left: 100px; }
    .der { right: 100px; }
    .titulo { font: 400 64px/1.15 var(--fuente-titulo); color: #fff; text-transform: uppercase; }
    .pie { display: flex; align-items: center; gap: 24px; font: 700 36px/1.2 var(--fuente-texto); }
    @keyframes aparece { from { opacity: 0; } }
    @keyframes golpe { from { transform: scale(2.2); opacity: 0; } to { transform: none; opacity: 1; } }
  `,
})
export class FalloTablero {
  readonly fallo = input.required<FalloVista>();
  /** Nombre del equipo que falló. */
  readonly equipo = input.required<string>();
  /** Los dos equipos, para dibujar sus avatares; sin ellos no se muestran. */
  readonly equipos = input<{ a: EquipoVista; b: EquipoVista } | null>(null);

  protected readonly t = TEXTOS.tablero;
  protected readonly titulo = computed(() => (this.fallo().tipo === 'Robo' ? this.t.roboFallado : this.t.noEstaX));
}
