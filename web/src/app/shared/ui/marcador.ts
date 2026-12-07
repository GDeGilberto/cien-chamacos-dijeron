import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Equipo, EquipoVista } from '../../core/contratos';
import { TEXTOS } from '../../core/textos';

/** Marcador de equipo (Figma 88:230): en control (borde verde) o en espera. */
@Component({
  selector: 'app-marcador',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': '"v-" + variante() + " equipo-" + lado()',
    '[class.en-control]': 'equipo().enControl',
    '[class.apagado]': 'apagado()',
    '[class.turno]': 'turno()',
    '[class.atenuado]': 'atenuado()',
  },
  template: `
    <div class="info">
      <span class="nombre">{{ variante() === 'celular' ? nombreCorto() : equipo().nombre }}</span>
      @if (variante() === 'tablero') {
        <span class="estado">{{ equipo().enControl ? textos.enControl : textos.enEspera }}</span>
      } @else if (turno()) {
        <span class="estado">{{ staff.turno }}</span>
      } @else if (atenuado()) {
        <span class="estado">{{ staff.espera }}</span>
      }
    </div>
    <span class="puntos">{{ equipo().puntos }}</span>
  `,
  styleUrl: './marcador.scss',
})
export class Marcador {
  readonly equipo = input.required<EquipoVista>();
  readonly lado = input.required<Equipo>();
  readonly variante = input<'tablero' | 'celular' | 'presentador'>('tablero');
  readonly apagado = input(false);
  /** Celular: el equipo que actua ahora (borde verde + etiqueta TURNO, no depende solo del color). */
  readonly turno = input(false);
  /** Celular: el equipo que espera, en gris como el rival atenuado del tablero (etiqueta ESPERA). */
  readonly atenuado = input(false);
  protected readonly textos = TEXTOS.tablero;
  protected readonly staff = TEXTOS.staff;

  /** "Los Tamaleros" → "TAMALEROS" en el celular, donde no cabe el artículo. */
  protected nombreCorto(): string {
    return this.equipo().nombre.replace(/^(los|las|el|la)\s+/i, '');
  }
}
