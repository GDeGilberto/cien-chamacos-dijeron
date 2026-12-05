import { ChangeDetectionStrategy, Component, computed, effect, input, signal } from '@angular/core';
import { RelojVista } from '../../core/contratos';

export type EstadoReloj = 'normal' | 'ultimos' | 'vencido' | 'pausado';

/** Segundos que se muestran: hacia arriba, para que "0" sea de verdad el final. */
export function segundosRestantes(reloj: RelojVista, ahora: number): number {
  const ms = reloj.venceEpochMs !== null ? reloj.venceEpochMs - ahora : (reloj.restanteMs ?? 0);
  return Math.max(0, Math.ceil(ms / 1000));
}

export function estadoDelReloj(reloj: RelojVista, ahora: number): EstadoReloj {
  if (reloj.venceEpochMs === null && (reloj.restanteMs ?? 0) > 0) return 'pausado';
  const s = segundosRestantes(reloj, ahora);
  if (s === 0) return 'vencido';
  return s <= 3 ? 'ultimos' : 'normal';
}

/**
 * Reloj (Figma 95:48). Anima con la fecha límite del servidor (`venceEpochMs`): el cliente solo cuenta hacia ella.
 * Últimos 3 s en rojo; al vencer, "TIEMPO". Con "más tiempo" usado, el aro es verde.
 */
@Component({
  selector: 'app-reloj',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': '"v-" + variante() + " e-" + estado()',
    '[class.mas-tiempo]': 'reloj().masTiempoUsado',
    role: 'timer',
    '[attr.aria-label]': 'segundos() + " segundos"',
  },
  template: `
    @if (variante() === 'tablero') {
      <span class="cifra">{{ segundos() }}</span>
      @if (estado() === 'vencido') {
        <span class="tiempo">TIEMPO</span>
      }
    } @else {
      <span class="cifra">0:{{ segundos() < 10 ? '0' : '' }}{{ segundos() }}</span>
    }
  `,
  styleUrl: './reloj.scss',
})
export class Reloj {
  readonly reloj = input.required<RelojVista>();
  readonly variante = input<'tablero' | 'celular' | 'grande' | 'banner'>('tablero');

  private readonly ahora = signal(Date.now());
  protected readonly segundos = computed(() => segundosRestantes(this.reloj(), this.ahora()));
  protected readonly estado = computed(() => estadoDelReloj(this.reloj(), this.ahora()));

  constructor() {
    effect((alLimpiar) => {
      const r = this.reloj();
      this.ahora.set(Date.now());
      if (r.venceEpochMs === null) return;
      const id = setInterval(() => this.ahora.set(Date.now()), 100);
      alLimpiar(() => clearInterval(id));
    });
  }
}
