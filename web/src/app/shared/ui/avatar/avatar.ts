import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import {
  AvatarEstado,
  AvatarId,
  COLOR_CUERPO_DEFECTO,
  COLOR_MEJILLA,
  ESTADOS,
  Forma,
  SILUETAS,
  TINTAS,
  transformDePostura,
} from './avatar-datos';

export type { AvatarEstado, AvatarId } from './avatar-datos';

/**
 * Avatar animado (decorativo). SVG en línea de 320 × 320 en capas:
 * sombra → personaje (cuerpo, brillo, adorno, cara) → extras de escena (confeti, burbujas).
 * Los datos de cada silueta y estado viven en `avatar-datos.ts`; la animación, en `avatar.scss`.
 */
@Component({
  selector: 'app-avatar',
  imports: [NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true', '[class]': '"e-" + estado()' },
  templateUrl: './avatar.html',
  styleUrl: './avatar.scss',
})
export class Avatar {
  readonly avatar = input<AvatarId>('chamaco');
  /** Color del cuerpo (hex). Es lo único que cambia con el color del equipo. */
  readonly color = input<string>(COLOR_CUERPO_DEFECTO);
  readonly estado = input<AvatarEstado>('espera');
  /** Lado en px; todo escala con el viewBox. */
  readonly tamano = input(320);

  protected readonly silueta = computed(() => SILUETAS[this.avatar()]);
  /** Lista de un elemento: al cambiar de estado se recrea la cara y entra con un fundido corto. */
  protected readonly caras = computed(() => [{ id: this.estado(), datos: ESTADOS[this.estado()] }]);
  protected readonly postura = computed(() => transformDePostura(ESTADOS[this.estado()].postura));
  protected readonly transformCara = computed(() => {
    const { x, y, s } = this.silueta().cara;
    // El punto de ojos (160, 150) debe caer en (x, y): cara.x = tx − 160·s, cara.y = ty − 150·s.
    return `translate(${+(x - 160 * s).toFixed(2)} ${+(y - 150 * s).toFixed(2)}) scale(${s})`;
  });

  protected readonly mejilla = COLOR_MEJILLA;
  protected tinta(t: Forma['relleno']): string {
    return t ? TINTAS[t] : 'none';
  }
}
