import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { RelojVista } from '../../core/contratos';
import { RelojServidor } from '../../core/reloj-servidor';

export type EstadoReloj = 'normal' | 'ultimos' | 'vencido' | 'pausado';

/** Lo más que puede marcar un reloj: 5 s (cara a cara y turno) o 10 s (robo), +5 s si se dio más tiempo. */
export function duracionMaxima(reloj: RelojVista): number {
  return (reloj.tipo === 'Robo' ? 10 : 5) + (reloj.masTiempoUsado ? 5 : 0);
}

/**
 * Segundos que se muestran: hacia arriba, para que "0" sea de verdad el final.
 * Nunca más que la duración del reloj (si el celular va atrasado no se ve "0:12" en un reloj de 10 s).
 */
export function segundosRestantes(reloj: RelojVista, ahora: number): number {
  const ms = reloj.venceEpochMs !== null ? reloj.venceEpochMs - ahora : (reloj.restanteMs ?? 0);
  return Math.min(duracionMaxima(reloj), Math.max(0, Math.ceil(ms / 1000)));
}

/**
 * Sin fecha límite: `restanteMs: 0` es el aviso de tiempo (vencido); cualquier otro valor, incluido null
 * (pausa recuperada, no se sabe cuánto quedaba), es pausa: no se pinta "TIEMPO" en rojo.
 */
export function estadoDelReloj(reloj: RelojVista, ahora: number): EstadoReloj {
  if (reloj.venceEpochMs === null) return reloj.restanteMs === 0 ? 'vencido' : 'pausado';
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

  private readonly servidor = inject(RelojServidor);
  private readonly ahora = signal(this.servidor.ahora());
  protected readonly segundos = computed(() => segundosRestantes(this.reloj(), this.ahora()));
  protected readonly estado = computed(() => estadoDelReloj(this.reloj(), this.ahora()));

  constructor() {
    effect((alLimpiar) => {
      const r = this.reloj();
      this.servidor.desfaseMs();
      this.ahora.set(this.servidor.ahora());
      if (r.venceEpochMs === null) return;
      const id = setInterval(() => this.ahora.set(this.servidor.ahora()), 100);
      alLimpiar(() => clearInterval(id));
    });
  }
}
