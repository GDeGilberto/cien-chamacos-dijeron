import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { AVATARES, AvatarId, COLORES, ColorId, NOMBRES_AVATAR, hexDeColor } from '../../core/apariencia';
import { Avatar } from '../../shared/ui/avatar/avatar';

/**
 * Elige el avatar y el color de un equipo (D-48). Lo que ya tomó el otro equipo queda deshabilitado y se dice por qué
 * (no solo con el color). La vista previa muestra el resultado con una cara contenta.
 */
@Component({
  selector: 'app-selector-apariencia',
  imports: [Avatar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="previa" aria-hidden="true">
      <app-avatar [avatar]="avatar()" [color]="hex()" estado="feliz" [tamano]="120" />
    </div>

    <p class="c-rotulo">Avatar</p>
    <div class="cuadricula" role="radiogroup" aria-label="Avatar">
      @for (id of avatares; track id) {
        <button
          type="button"
          class="opcion"
          role="radio"
          [class.elegido]="avatar() === id"
          [attr.aria-checked]="avatar() === id"
          [attr.aria-label]="nombres[id] + (avatarOcupado() === id ? ', ya lo tiene el otro equipo' : '')"
          [disabled]="avatarOcupado() === id"
          (click)="avatar.set(id)"
        >
          <app-avatar [avatar]="id" [color]="hex()" [tamano]="52" />
        </button>
      }
    </div>
    @if (avatarOcupado(); as o) {
      <p class="c-nota aviso">{{ nombres[o] }}: ya lo tiene el otro equipo</p>
    }

    <p class="c-rotulo">Color</p>
    <div class="paleta" role="radiogroup" aria-label="Color">
      @for (c of colores; track c.id) {
        <button
          type="button"
          class="color"
          role="radio"
          [class.elegido]="color() === c.id"
          [style.background]="c.hex"
          [attr.aria-checked]="color() === c.id"
          [attr.aria-label]="c.nombre + (colorOcupado() === c.id ? ', ya lo tiene el otro equipo' : '')"
          [disabled]="colorOcupado() === c.id"
          (click)="color.set(c.id)"
        ></button>
      }
    </div>
    @if (nombreColorOcupado(); as n) {
      <p class="c-nota aviso">{{ n }}: ya lo tiene el otro equipo</p>
    }
  `,
  styles: `
    :host { display: block; }
    .previa { display: flex; justify-content: center; padding: 8px 0 4px; }
    .cuadricula { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 8px 0; }
    .opcion {
      display: grid; place-items: center; padding: 6px; min-height: 60px;
      border: 2px solid transparent; border-radius: 14px; background: var(--color-indigo-800, #1b1450); cursor: pointer;
    }
    .opcion.elegido { border-color: var(--color-gold-400, #ffc62b); }
    .opcion:disabled { opacity: 0.35; cursor: not-allowed; filter: grayscale(0.8); }
    .paleta { display: grid; grid-template-columns: repeat(6, 1fr); gap: 10px; margin: 8px 0; }
    .color {
      aspect-ratio: 1; min-width: 40px; min-height: 40px; border-radius: 50%;
      border: 3px solid transparent; cursor: pointer;
    }
    .color.elegido { border-color: #fff; box-shadow: 0 0 0 2px var(--color-indigo-900, #0d0838); }
    .color:disabled { opacity: 0.3; cursor: not-allowed; }
    .aviso { margin: 0 0 8px; text-transform: uppercase; }
    button:focus-visible { outline: 3px solid var(--color-gold-400, #ffc62b); outline-offset: 2px; }
  `,
})
export class SelectorApariencia {
  readonly avatar = model.required<AvatarId>();
  readonly color = model.required<ColorId>();
  /** Lo que el otro equipo ya eligió: no se puede repetir. */
  readonly avatarOcupado = input<AvatarId | null>(null);
  readonly colorOcupado = input<ColorId | null>(null);

  protected readonly avatares = AVATARES;
  protected readonly colores = COLORES;
  protected readonly nombres = NOMBRES_AVATAR;
  protected readonly hex = computed(() => hexDeColor(this.color()));
  protected readonly nombreColorOcupado = computed(() => COLORES.find((c) => c.id === this.colorOcupado())?.nombre ?? null);
}
