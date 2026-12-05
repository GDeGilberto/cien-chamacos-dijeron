import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { CasillaVista } from '../../core/contratos';
import { TEXTOS } from '../../core/textos';

export type VarianteCasilla = 'tablero' | 'cara' | 'celular' | 'lista';

/**
 * Casilla de respuesta (Figma 88:229). Oculta: solo el número. Revelada: texto y puntos.
 * En el tablero una casilla oculta nunca trae texto (ADR 0009); aun así, el texto solo se pinta si está revelada.
 * En `celular` (staff) la oculta muestra el texto en blanco porque el staff ve todo.
 */
@Component({
  selector: 'app-casilla',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': '"v-" + variante()',
    '[class.revelada]': 'casilla().revelada || valeCero()',
    '[class.cero]': 'valeCero()',
  },
  template: `
    @if (mostrarTexto()) {
      <div class="cara" [class.volteo]="casilla().revelada || valeCero()">
        <span class="numero">{{ casilla().numero }}</span>
        <span class="texto">{{ casilla().texto }}</span>
        @if (valeCero()) {
          <span class="cero-etiqueta">{{ valeCeroTexto }}</span>
        }
        @if (casilla().revelada && variante() === 'celular') {
          <img class="palomita" src="/assets/iconos/palomita.svg" alt="" width="22" height="22" />
        }
        <span class="puntos">{{ casilla().puntos }}</span>
      </div>
    } @else {
      <div class="cara oculta">
        <span class="numero">{{ casilla().numero }}</span>
        @if (variante() === 'lista') {
          <span class="texto">? ? ? ? ?</span>
        }
      </div>
    }
  `,
  styleUrl: './casilla.scss',
})
export class Casilla {
  readonly casilla = input.required<CasillaVista>();
  readonly variante = input<VarianteCasilla>('tablero');

  protected readonly valeCeroTexto = TEXTOS.tablero.valeCero;
  /** Revelada al cerrar la ronda (R-BAN-03): el tablero la recibe sin `revelada`, con texto y 0 puntos. */
  protected readonly valeCero = computed(() => this.casilla().texto !== null && this.casilla().puntos === 0);
  protected readonly mostrarTexto = computed(() => {
    const c = this.casilla();
    if (c.texto === null) return false;
    return c.revelada || this.valeCero() || this.variante() === 'celular';
  });
}
