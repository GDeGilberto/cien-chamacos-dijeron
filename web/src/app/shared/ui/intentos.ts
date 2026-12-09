import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { VistaComun } from '../../core/contratos';
import { TEXTOS } from '../../core/textos';

/**
 * "PREGUNTA 1 DE 2" en el desempate; "CICLO 1 DE 2" en la muerte súbita solo si la partida cambia de pregunta (R-CAC-14);
 * null en las demás fases: en la ronda ya no hay ciclos (D-46).
 */
export function etiquetaDeCiclo(c: VistaComun | null): string | null {
  if (!c) return null;
  if (c.fase === 'Desempate' && c.preguntaDesempate !== null) return TEXTOS.preguntaDesempate(c.preguntaDesempate);
  const ms = c.muerteSubita;
  return ms && ms.deCiclos !== null ? TEXTOS.cicloMuerteSubita(ms.ciclo, ms.deCiclos) : null;
}

/**
 * Lo que respondieron en el cara a cara o el desempate (P-STF-04/07, P-PRE-02/04).
 * Solo dice la respuesta si está revelada: el servidor manda `texto` null si no (ADR 0009).
 */
@Component({
  selector: 'app-intentos',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': '"v-" + variante()' },
  template: `
    @for (i of lista(); track $index) {
      <div class="intento" [class.no-esta]="i.noEsta">
        <p class="c-rotulo quien">{{ t.intentoQuien(i.jugador.toUpperCase(), nombre(i.equipo).toUpperCase()) }}</p>
        <p class="c-subtitulo que">{{ t.intentoQue(i) }}</p>
      </div>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 8px; }
    .intento { padding: 10px 14px; border: 2px solid var(--border-default); border-radius: var(--radius-lg); background: var(--bg-surface); }
    .quien { color: var(--text-secondary); }
    .que { color: var(--text-accent); }
    .no-esta .que { color: var(--text-danger); }
  `,
})
export class Intentos {
  readonly comun = input.required<VistaComun>();
  readonly variante = input<'celular' | 'presentador'>('celular');
  /** Solo los últimos N (por ejemplo, el ciclo actual). */
  readonly ultimos = input<number | null>(null);
  protected readonly t = TEXTOS;
  protected readonly lista = computed(() => {
    const todos = this.comun().intentos;
    const n = this.ultimos();
    return n === null ? todos : todos.slice(-n);
  });

  protected nombre(e: 'A' | 'B'): string {
    return (e === 'A' ? this.comun().a : this.comun().b).nombre;
  }
}
