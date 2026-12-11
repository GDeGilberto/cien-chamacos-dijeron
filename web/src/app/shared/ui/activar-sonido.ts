import { ChangeDetectionStrategy, Component, HostListener, inject } from '@angular/core';
import { TEXTOS } from '../../core/textos';
import { ServicioSonido } from '../../core/sonido/servicio-sonido';

/**
 * Pide activar el sonido del tablero (D-51): el navegador no deja sonar sin un clic o una tecla, y también lo vuelve a
 * suspender (pestaña en segundo plano, bloqueo). Cubre la escena atenuada con un botón grande que pulsa; un clic en
 * cualquier parte o cualquier tecla lo activan. Desaparece en cuanto el sonido queda listo.
 */
@Component({
  selector: 'app-activar-sonido',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!s.listo()) {
      <div class="velo">
        <p class="titulo">{{ t.sonidoApagadoTitulo }}</p>
        <button type="button" class="boton">{{ t.activarSonido }}</button>
        <p class="ayuda">{{ t.activarSonidoAyuda }}</p>
      </div>
    }
  `,
  styles: `
    :host {
      position: absolute;
      inset: 0;
      z-index: 60;
      pointer-events: none;
    }
    .velo {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 40px;
      background: rgb(6 8 26 / 78%);
      pointer-events: auto;
      cursor: pointer;
    }
    .titulo {
      font: 400 64px/1.1 var(--fuente-titulo);
      color: #fff;
      text-align: center;
    }
    .boton {
      padding: 26px 72px;
      border: 0;
      border-radius: 20px;
      background: var(--color-gold-500);
      color: var(--color-indigo-900);
      font: 400 72px/1 var(--fuente-titulo);
      cursor: pointer;
      animation: pulso 1.6s ease-out infinite;
    }
    .ayuda {
      font: 700 30px/1.3 var(--fuente-texto);
      color: var(--color-blue-200);
      text-align: center;
    }
    @keyframes pulso {
      0% { box-shadow: 0 0 0 0 rgb(255 193 7 / 70%); }
      100% { box-shadow: 0 0 0 48px rgb(255 193 7 / 0%); }
    }
    @media (prefers-reduced-motion: reduce) {
      .boton { animation: none; box-shadow: 0 0 0 10px rgb(255 193 7 / 35%); }
    }
  `,
})
export class ActivarSonido {
  protected readonly s = inject(ServicioSonido);
  protected readonly t = TEXTOS.tablero;

  /** Un clic en cualquier parte del velo (el botón incluido, por burbujeo) activa el sonido. */
  @HostListener('click')
  protected activar() {
    void this.s.activar();
  }

  @HostListener('document:keydown', ['$event'])
  protected tecla(e: KeyboardEvent) {
    if (this.s.listo() || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    this.activar();
  }
}
