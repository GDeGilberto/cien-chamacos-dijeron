import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { CasillaVista } from '../../../core/contratos';
import { Casilla } from '../../../shared/ui/casilla';

/**
 * Rejilla de casillas del tablero, compartida por la ronda, el robo y el fin de ronda.
 * Intercaladas como en Figma: 1, 3, 5 a la izquierda y 2, 4, 6 a la derecha.
 * `faltantes`: solo en el fin de ronda; muestra apagadas, sin etiqueta, las que llegan sin revelar pero con texto (R-BAN-03).
 */
@Component({
  selector: 'app-rejilla-respuestas',
  imports: [Casilla],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.compacta]': 'compacta()', '[style.--filas]': 'filas()' },
  template: `
    @for (col of columnas(); track $index) {
      <div class="col">
        @for (c of col; track c.numero) {
          <app-casilla [casilla]="c" [variante]="compacta() ? 'compacta' : 'tablero'" [faltante]="faltantes()" [animar]="animar()" />
        }
      </div>
    }
  `,
  styles: `
    :host { display: flex; flex: 1; gap: 28px; min-height: 0; }
    :host(.compacta) { gap: 20px; }
    .col { display: grid; flex: 1; grid-template-rows: repeat(var(--filas), minmax(0, 1fr)); gap: 18px; min-width: 0; }
    :host(.compacta) .col { gap: 12px; }
  `,
})
export class RejillaRespuestas {
  readonly casillas = input.required<CasillaVista[]>();
  readonly compacta = input(false);
  readonly faltantes = input(false);
  readonly animar = input(true);

  protected readonly columnas = computed((): [CasillaVista[], CasillaVista[]] => {
    const c = this.casillas();
    return [c.filter((_, i) => i % 2 === 0), c.filter((_, i) => i % 2 === 1)];
  });
  protected readonly filas = computed(() => Math.ceil(this.casillas().length / 2));
}

