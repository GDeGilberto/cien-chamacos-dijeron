import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ConexionJuego } from '../../core/conexion-juego';
import { TEXTOS } from '../../core/textos';
import { CuentaNoMolestar } from '../../shared/ui/cuenta-no-molestar';
import { Dialogo } from '../../shared/ui/dialogo';

/**
 * R-SAL-16 (Figma 22 · L1, L2, L2b): botón de campana tachada en la cabecera del presentador que abre la hoja «Avisos»
 * con el interruptor «No molestar 10 min». El presentador no tiene «Más acciones»; esta hoja es su único ajuste.
 */
@Component({
  selector: 'app-boton-no-molestar',
  imports: [CuentaNoMolestar, Dialogo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" class="campana" [class.activo]="conexion.noMolestarHastaMs() !== null" [attr.aria-label]="t.noMolestarBoton" aria-haspopup="dialog" (click)="abierta.set(true)">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M8.7 3A6 6 0 0 1 18 8a21.3 21.3 0 0 0 .6 5" />
        <path d="M17 17H3s3-2 3-9a4.67 4.67 0 0 1 .3-1.7" />
        <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        <path d="m2 2 20 20" />
      </svg>
    </button>
    @if (abierta()) {
      <div class="fondo" aria-hidden="true" (click)="abierta.set(false)"></div>
      <div class="hoja" appDialogo (cerrar)="abierta.set(false)" role="dialog" aria-modal="true" aria-labelledby="no-molestar-titulo">
        <span class="asa" aria-hidden="true"></span>
        <h2 id="no-molestar-titulo" class="c-rotulo">{{ t.avisosTitulo }}</h2>
        <button type="button" class="opcion c-cuerpo-grande" role="switch" [attr.aria-checked]="conexion.noMolestarHastaMs() !== null" (click)="alternar()">
          {{ t.noMolestar }} <span class="interruptor" [class.on]="conexion.noMolestarHastaMs() !== null" aria-hidden="true"></span>
        </button>
        <p class="c-nota ayuda">
          {{ t.noMolestarAyuda }}
          @if (conexion.noMolestarHastaMs(); as hasta) {
            Quedan <app-cuenta-no-molestar [hastaMs]="hasta" />.
          }
        </p>
      </div>
    }
  `,
  styles: `
    .campana {
      display: grid;
      place-items: center;
      width: 34px;
      height: 34px;
      padding: 0;
      border: 2px solid var(--border-default);
      border-radius: 50%;
      background: transparent;
      color: var(--text-primary);
      cursor: pointer;
    }
    .campana.activo {
      background: var(--color-amber-400, #f5c542);
    }
    .fondo {
      position: fixed;
      inset: 0;
      z-index: 40;
      background: rgb(0 0 0 / 60%);
    }
    .hoja {
      position: fixed;
      inset: auto 0 0;
      z-index: 41;
      display: flex;
      flex-direction: column;
      gap: 10px;
      max-width: 520px;
      margin: 0 auto;
      padding: 10px 20px calc(24px + env(safe-area-inset-bottom));
      border-top: 3px solid var(--border-default);
      border-radius: 24px 24px 0 0;
      background: var(--color-cream-50);
      color: var(--text-primary);
    }
    .asa {
      align-self: center;
      width: 48px;
      height: 5px;
      border-radius: 3px;
      background: var(--color-navy-600);
    }
    h2 {
      margin: 0;
      color: var(--text-accent);
    }
    .opcion {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      min-height: 56px;
      padding: 0;
      border: 0;
      background: none;
      color: var(--text-primary);
      text-align: left;
      cursor: pointer;
    }
    .interruptor {
      position: relative;
      width: 48px;
      height: 28px;
      border-radius: 14px;
      background: var(--color-navy-600);
    }
    .interruptor::after {
      content: '';
      position: absolute;
      top: 3px;
      left: 3px;
      width: 22px;
      height: 22px;
      border-radius: 50%;
      background: #fff;
      transition: transform var(--motion-fast);
    }
    .interruptor.on {
      background: var(--color-green-700);
    }
    .interruptor.on::after {
      transform: translateX(20px);
    }
    .ayuda {
      margin: 0;
      color: var(--text-secondary);
    }
  `,
})
export class BotonNoMolestar {
  protected readonly conexion = inject(ConexionJuego);
  protected readonly t = TEXTOS.presentador;
  protected readonly abierta = signal(false);

  protected alternar() {
    void this.conexion.noMolestar(this.conexion.noMolestarHastaMs() === null);
  }
}
