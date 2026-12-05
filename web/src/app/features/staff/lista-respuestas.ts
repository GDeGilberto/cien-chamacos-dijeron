import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { CasillaVista } from '../../core/contratos';
import { Casilla } from '../../shared/ui/casilla';
import { Pulsar } from '../../shared/ui/pulsar';

/** Respuestas en el celular del staff. Tocar una oculta = acierto; tocar una revelada = repetida. */
@Component({
  selector: 'app-lista-respuestas',
  imports: [Casilla, Pulsar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (c of casillas(); track c.numero) {
      <button
        type="button"
        class="fila"
        [disabled]="bloqueada() || (c.revelada ? !puedeRevelada() : !puedeOculta())"
        [attr.aria-busy]="esperandoNumero() === c.numero"
        [attr.aria-label]="c.numero + '. ' + (c.texto ?? '') + ', ' + (c.puntos ?? '') + ' puntos' + (c.revelada ? ', revelada' : '')"
        (appPulsar)="elegir.emit(c)"
      >
        <app-casilla [casilla]="c" variante="celular" />
      </button>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 6px; }
    .fila { display: block; width: 100%; padding: 0; border: 0; background: none; text-align: left; cursor: pointer; touch-action: manipulation; }
    .fila app-casilla { min-height: 48px; }
    .fila:disabled { cursor: default; }
    .fila:active:not(:disabled) { transform: translateY(2px); }
    .fila[aria-busy='true'] { opacity: 0.6; }
  `,
})
export class ListaRespuestas {
  readonly casillas = input.required<CasillaVista[]>();
  readonly puedeOculta = input(false);
  readonly puedeRevelada = input(false);
  readonly bloqueada = input(false);
  readonly esperandoNumero = input<number | null>(null);
  readonly elegir = output<CasillaVista>();
}
