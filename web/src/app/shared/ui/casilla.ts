import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { CasillaVista } from '../../core/contratos';
import { TEXTOS } from '../../core/textos';

export type VarianteCasilla = 'tablero' | 'compacta' | 'cara' | 'celular' | 'lista';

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
    '[class.faltante]': 'esFaltante()',
  },
  template: `
    @if (mostrarTexto()) {
      <div class="cara" [class.volteo]="(animar() && (casilla().revelada || valeCero())) || esFaltante()" [class.faltante]="esFaltante()">
        <span class="numero">{{ casilla().numero }}</span>
        <span class="texto">{{ casilla().texto }}</span>
        @if (valeCero()) {
          <span class="cero-etiqueta">{{ valeCeroTexto }}</span>
        }
        @if (esFaltante()) {
          <span class="faltante-etiqueta">{{ noSalioTexto }}</span>
        }
        @if (casilla().revelada && variante() === 'celular') {
          <img class="palomita" src="/assets/iconos/palomita.svg" alt="" width="22" height="22" />
        }
        @if (!esFaltante()) {
          <span class="puntos">{{ casilla().puntos }}</span>
        }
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
  /**
   * Señal explícita del padre (fin de ronda): la respuesta no salió y el servidor la mandó con texto al cerrar.
   * Sin esta señal, una oculta nunca pinta su texto en el tablero (ADR 0009).
   */
  readonly faltante = input(false);
  /** Falso: sin animación de volteo (p. ej. al pasar de la ronda al robo, las ya reveladas no se re-animan). */
  readonly animar = input(true);

  protected readonly valeCeroTexto = TEXTOS.tablero.valeCero;
  protected readonly noSalioTexto = TEXTOS.tablero.noSalio;
  /** Staff y presentador ven todo: ahí "vale 0" sí se deduce de los puntos. En el tablero solo manda `faltante`. */
  protected readonly valeCero = computed(
    () => (this.variante() === 'celular' || this.variante() === 'lista') && this.casilla().texto !== null && this.casilla().puntos === 0,
  );
  protected readonly esFaltante = computed(() => this.faltante() && !this.casilla().revelada && this.casilla().texto !== null);
  protected readonly mostrarTexto = computed(() => {
    const c = this.casilla();
    if (c.texto === null) return false;
    return c.revelada || this.esFaltante() || this.valeCero() || this.variante() === 'celular';
  });
}
