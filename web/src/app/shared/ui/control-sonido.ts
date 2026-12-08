import { ChangeDetectionStrategy, Component, HostListener, inject } from '@angular/core';
import { ServicioSonido } from '../../core/sonido/servicio-sonido';

/**
 * Control del sonido del tablero: "Activar sonido" (el navegador pide un clic), silencio, música y volumen.
 * Atajos: M silencia, flechas arriba/abajo mueven el volumen. Va en una esquina y se atenúa para no estorbar al proyector.
 */
@Component({
  selector: 'app-control-sonido',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!s.listo()) {
      <button type="button" class="activar" (click)="s.activar()">🔈 Activar sonido</button>
    } @else {
      <div class="barra" role="group" aria-label="Sonido">
        <button
          type="button"
          [attr.aria-pressed]="!s.suena()"
          [attr.aria-label]="s.suena() ? 'Silenciar (M)' : 'Quitar silencio (M)'"
          (click)="s.alternarSilencio()"
        >
          {{ s.suena() ? '🔊' : '🔇' }}
        </button>
        <button
          type="button"
          [attr.aria-pressed]="s.musica()"
          aria-label="Música de fondo"
          (click)="s.alternarMusica()"
        >
          🎵 {{ s.musica() ? 'sí' : 'no' }}
        </button>
        <button
          type="button"
          [attr.aria-pressed]="s.efectos()"
          aria-label="Efectos de sonido"
          (click)="s.alternarEfectos()"
        >
          🔔 {{ s.efectos() ? 'sí' : 'no' }}
        </button>
        <input
          type="range"
          min="0"
          max="100"
          step="5"
          aria-label="Volumen"
          [value]="s.volumen() * 100"
          (input)="cambiar($event)"
        />
      </div>
    }
  `,
  styles: `
    :host {
      position: absolute;
      left: 480px;
      top: 32px;
      z-index: 40;
    }
    /* Arriba, entre EN VIVO y la píldora de ronda: abajo taparía el marcador. Atenuado hasta que se le acerca el cursor. */
    .barra {
      display: flex;
      align-items: center;
      gap: 12px;
      opacity: 0.35;
      transition: opacity 0.2s;
    }
    :host(:hover) .barra,
    :host(:focus-within) .barra {
      opacity: 1;
    }
    button {
      padding: 6px 14px;
      border: 2px solid var(--color-gold-500);
      border-radius: 999px;
      background: var(--color-indigo-900);
      color: var(--color-gold-500);
      font: 700 24px/1.2 var(--fuente-texto);
      cursor: pointer;
    }
    .activar {
      font-size: 28px;
      opacity: 1;
    }
    input {
      width: 120px;
      accent-color: var(--color-gold-500);
    }
  `,
})
export class ControlSonido {
  protected readonly s = inject(ServicioSonido);

  protected cambiar(e: Event) {
    this.s.ajustarVolumen(Number((e.target as HTMLInputElement).value) / 100);
  }

  @HostListener('document:keydown', ['$event'])
  protected tecla(e: KeyboardEvent) {
    if (!this.s.listo() || (e.target as HTMLElement | null)?.tagName === 'INPUT') return;
    if (e.key === 'm' || e.key === 'M') this.s.alternarSilencio();
    else if (e.key === 'ArrowUp') this.s.ajustarVolumen(this.s.volumen() + 0.1);
    else if (e.key === 'ArrowDown') this.s.ajustarVolumen(this.s.volumen() - 0.1);
  }
}
