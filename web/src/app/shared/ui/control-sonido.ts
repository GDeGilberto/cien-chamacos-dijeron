import { ChangeDetectionStrategy, Component, HostListener, inject } from '@angular/core';
import { MusicaTablero } from '../../core/musica-tablero';
import { ServicioSonido } from '../../core/sonido/servicio-sonido';
import { TEXTOS } from '../../core/textos';

/**
 * Control del sonido del tablero (D-51): silencio y dos filas, una de música y una de efectos, cada una con su interruptor y su
 * barra de volumen. Solo aparece con el sonido activado (antes lo pide `ActivarSonido`). Si la canción falla, una píldora lo avisa.
 * Atajos: M silencia, flechas arriba/abajo mueven los dos volúmenes. Va en una esquina y se atenúa para no estorbar al proyector.
 */
@Component({
  selector: 'app-control-sonido',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (s.listo()) {
      <div class="barra" role="group" aria-label="Sonido">
        <button
          type="button"
          class="silencio"
          [attr.aria-pressed]="!s.suena()"
          [attr.aria-label]="s.suena() ? 'Silenciar (M)' : 'Quitar silencio (M)'"
          (click)="s.alternarSilencio()"
        >
          {{ s.suena() ? '🔊' : '🔇' }}
        </button>
        <div class="filas">
          <div class="fila">
            <button
              type="button"
              [attr.aria-pressed]="s.musica()"
              aria-label="Música de fondo"
              (click)="s.alternarMusica()"
            >
              🎵 {{ s.musica() ? 'sí' : 'no' }}
            </button>
            <input
              type="range"
              min="0"
              max="100"
              step="5"
              aria-label="Volumen de la música"
              [value]="s.volumenMusica() * 100"
              (input)="cambiarMusica($event)"
            />
          </div>
          <div class="fila">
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
              aria-label="Volumen de los efectos"
              [value]="s.volumen() * 100"
              (input)="cambiarEfectos($event)"
            />
          </div>
        </div>
      </div>
      @if (musica.fallando()) {
        <p class="falla" role="status">{{ t.cancionFalla }}</p>
      }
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
    .filas {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .fila {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    button {
      padding: 4px 14px;
      border: 2px solid var(--color-gold-500);
      border-radius: 999px;
      background: var(--color-indigo-900);
      color: var(--color-gold-500);
      font: 700 22px/1.2 var(--fuente-texto);
      cursor: pointer;
    }
    .silencio {
      font-size: 28px;
    }
    input {
      width: 120px;
      accent-color: var(--color-gold-500);
    }
    /* Aviso discreto: siempre visible (no se atenúa) mientras la canción falla. */
    .falla {
      margin-top: 6px;
      padding: 3px 14px;
      border: 2px solid var(--color-gold-500);
      border-radius: 999px;
      background: var(--color-indigo-900);
      color: var(--color-gold-500);
      font: 700 18px/1.3 var(--fuente-texto);
      white-space: nowrap;
    }
  `,
})
export class ControlSonido {
  protected readonly s = inject(ServicioSonido);
  protected readonly musica = inject(MusicaTablero);
  protected readonly t = TEXTOS.tablero;

  protected cambiarMusica(e: Event) {
    this.s.ajustarVolumenMusica(Number((e.target as HTMLInputElement).value) / 100);
  }

  protected cambiarEfectos(e: Event) {
    this.s.ajustarVolumen(Number((e.target as HTMLInputElement).value) / 100);
  }

  @HostListener('document:keydown', ['$event'])
  protected tecla(e: KeyboardEvent) {
    if (!this.s.listo() || (e.target as HTMLElement | null)?.tagName === 'INPUT') return;
    if (e.key === 'm' || e.key === 'M') this.s.alternarSilencio();
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      // Las flechas mueven las dos barras juntas, como un volumen general.
      const paso = e.key === 'ArrowUp' ? 0.1 : -0.1;
      this.s.ajustarVolumen(this.s.volumen() + paso);
      this.s.ajustarVolumenMusica(this.s.volumenMusica() + paso);
    }
  }
}
