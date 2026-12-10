import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { esAvatar, hexDeColor } from '../../core/apariencia';
import { Equipo, EquipoVista } from '../../core/contratos';
import { EmocionTablero } from '../../core/emocion-tablero';
import { TEXTOS } from '../../core/textos';
import { Avatar, AvatarId } from './avatar/avatar';

/** Marcador de equipo (Figma 88:230): en control (borde verde) o en espera. */
@Component({
  selector: 'app-marcador',
  imports: [Avatar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': '"v-" + variante() + " equipo-" + lado()',
    '[class.en-control]': 'equipo().enControl',
    '[class.apagado]': 'apagado()',
    '[class.turno]': 'turno()',
    '[class.atenuado]': 'atenuado()',
  },
  template: `
    @if (variante() === 'tablero') {
      <app-avatar class="avatar" [avatar]="avatarId()" [color]="colorHex()" [estado]="emocion.estado()[lado()]" [tamano]="150" />
    }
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
    <span class="puntos">{{ mostrados() }}</span>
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
  /** El equipo que espera, en gris: en el celular (etiqueta ESPERA en rojo) y en el tablero, para que digan lo mismo. */
  readonly atenuado = input(false);
  protected readonly emocion = inject(EmocionTablero);
  protected readonly avatarId = computed(() => (esAvatar(this.equipo().avatar) ? this.equipo().avatar : 'chamaco') as AvatarId);
  protected readonly colorHex = computed(() => hexDeColor(this.equipo().color));
  protected readonly textos = TEXTOS.tablero;
  protected readonly staff = TEXTOS.staff;
  /** En el tablero los puntos suben número a número al repartir; en los demás, y con movimiento reducido, saltan directo. */
  protected readonly mostrados = signal<number | null>(null);

  constructor() {
    let cuadro = 0;
    inject(DestroyRef).onDestroy(() => cancelAnimationFrame(cuadro));
    effect(() => {
      const meta = this.equipo().puntos;
      const animar =
        this.variante() === 'tablero' &&
        typeof matchMedia === 'function' &&
        !matchMedia('(prefers-reduced-motion: reduce)').matches;
      untracked(() => {
        cancelAnimationFrame(cuadro);
        const desde = this.mostrados();
        if (!animar || desde === null || desde === meta) {
          this.mostrados.set(meta);
          return;
        }
        const inicio = performance.now();
        const dur = Math.min(1200, 300 + Math.abs(meta - desde) * 20);
        const paso = (ahora: number) => {
          const f = Math.min(1, (ahora - inicio) / dur);
          this.mostrados.set(Math.round(desde + (meta - desde) * f));
          if (f < 1) cuadro = requestAnimationFrame(paso);
        };
        cuadro = requestAnimationFrame(paso);
      });
    });
  }

  /** "Los Tamaleros" → "TAMALEROS" en el celular, donde no cabe el artículo. */
  protected nombreCorto(): string {
    return this.equipo().nombre.replace(/^(los|las|el|la)\s+/i, '');
  }
}
