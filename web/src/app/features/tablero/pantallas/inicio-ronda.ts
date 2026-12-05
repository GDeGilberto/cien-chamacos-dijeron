import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { VistaTablero } from '../../../core/contratos';
import { TEXTOS } from '../../../core/textos';
import { Foquitos } from '../../../shared/ui/foquitos';

/** P-TAB-07 Inicio de ronda: "RONDA 2 · VALE ×2" (se muestra 4 s al abrir cada ronda). */
@Component({
  selector: 'app-inicio-ronda-tablero',
  imports: [Foquitos],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-foquitos />
    @if (vista().comun.ronda; as r) {
      <p class="ante">{{ t.lasRespuestasValen }}</p>
      <p class="ronda">RONDA {{ r.numero }}</p>
      <p class="vale">VALE <span>×{{ r.multiplicador }}</span></p>
      <p class="marcador">
        <span class="a">{{ vista().comun.a.nombre }} {{ vista().comun.a.puntos }}</span>
        <span aria-hidden="true">·</span>
        <span class="b">{{ vista().comun.b.nombre }} {{ vista().comun.b.puntos }}</span>
      </p>
    }
  `,
  styles: `
    :host { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 20px; animation: entra 400ms ease-out both; }
    .ante { font: 700 44px/1.2 var(--fuente-texto); color: var(--color-blue-200); }
    .ronda { font: 400 260px/1 var(--fuente-titulo); color: #fff; }
    .vale {
      padding: 6px 70px; border-radius: 999px; font: 400 120px/1.15 var(--fuente-titulo); color: var(--color-indigo-900);
      background: var(--efecto-oro); box-shadow: 0 8px 0 var(--efecto-oro-sombra);
    }
    .marcador { display: flex; gap: 40px; font: 700 40px/1.2 var(--fuente-texto); color: var(--color-blue-200); text-transform: uppercase; }
    .a { color: #ff9a4a; }
    .b { color: #2fd2c0; }
    @keyframes entra { from { opacity: 0; transform: scale(0.94); } to { opacity: 1; transform: none; } }
  `,
})
export class InicioRondaTablero {
  readonly vista = input.required<VistaTablero>();
  protected readonly t = TEXTOS.tablero;
}
