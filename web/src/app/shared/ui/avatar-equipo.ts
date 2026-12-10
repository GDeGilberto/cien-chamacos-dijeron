import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { esAvatar, hexDeColor } from '../../core/apariencia';
import { Equipo, EquipoVista } from '../../core/contratos';
import { EmocionTablero } from '../../core/emocion-tablero';
import { Avatar, AvatarEstado, AvatarId } from './avatar/avatar';

/**
 * Avatar de un equipo en el tablero: su dibujo y color, con la emoción que le toca ahora (`EmocionTablero`).
 * Con `estado` fijo se ignora la emoción del servicio (p. ej. "ladrón" en el robo).
 */
@Component({
  selector: 'app-avatar-equipo',
  imports: [Avatar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: block; line-height: 0' },
  template: `<app-avatar [avatar]="avatarId()" [color]="colorHex()" [estado]="estadoActual()" [tamano]="tamano()" />`,
})
export class AvatarEquipo {
  readonly equipo = input.required<EquipoVista>();
  readonly lado = input.required<Equipo>();
  readonly tamano = input(200);
  /** Estado forzado; sin él, el de `EmocionTablero` para ese lado. */
  readonly estado = input<AvatarEstado | null>(null);
  private readonly emocion = inject(EmocionTablero);

  protected readonly avatarId = computed(() => (esAvatar(this.equipo().avatar) ? this.equipo().avatar : 'chamaco') as AvatarId);
  protected readonly colorHex = computed(() => hexDeColor(this.equipo().color));
  protected readonly estadoActual = computed(() => this.estado() ?? this.emocion.estado()[this.lado()]);
}
