import { ChangeDetectionStrategy, Component, computed, input, model, output } from '@angular/core';
import { AVATARES, AvatarId, COLORES, ColorId, NOMBRES_AVATAR, hexDeColor } from '../../core/apariencia';
import { TEXTOS } from '../../core/textos';
import { Avatar } from '../../shared/ui/avatar/avatar';
import { Dialogo } from '../../shared/ui/dialogo';

/**
 * Hoja inferior para elegir el avatar y el color de un equipo (D-48). Los cambios se aplican al instante.
 * Lo que ya tomó el otro equipo queda atenuado y deshabilitado, y se dice por escrito (no solo con el color).
 * Foco atrapado, Escape o toque fuera la cierran, y el foco vuelve al botón que la abrió (directiva `Dialogo`).
 */
@Component({
  selector: 'app-hoja-apariencia',
  imports: [Avatar, Dialogo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="fondo" aria-hidden="true" (click)="cerrar.emit()"></div>
    <div class="hoja" appDialogo (cerrar)="cerrar.emit()" role="dialog" aria-modal="true" aria-labelledby="hoja-apariencia-titulo">
      <span class="asa" aria-hidden="true"></span>
      <div class="cabecera">
        <app-avatar [avatar]="avatar()" [color]="hex()" estado="feliz" [tamano]="72" />
        <div class="quien">
          <p id="hoja-apariencia-titulo" class="c-rotulo">{{ t.equipo(numero()) }}</p>
          <p class="c-cuerpo-grande nombre">{{ nombre() }}</p>
        </div>
      </div>

      <p class="c-rotulo seccion" id="hoja-avatar">{{ tx.avatar }}</p>
      <div class="fila avatares" role="radiogroup" aria-labelledby="hoja-avatar">
        @for (id of avatares; track id) {
          <button
            type="button"
            class="opcion"
            role="radio"
            [class.elegido]="avatar() === id"
            [attr.aria-checked]="avatar() === id"
            [attr.tabindex]="avatar() === id ? 0 : -1"
            [attr.aria-label]="nombres[id] + (avatarOcupado() === id ? tx.ocupadoEtiqueta : '')"
            [disabled]="avatarOcupado() === id"
            (click)="avatar.set(id)"
            (keydown)="flecha($event)"
          >
            <app-avatar [avatar]="id" [color]="hex()" [tamano]="32" />
          </button>
        }
      </div>

      <p class="c-rotulo seccion" id="hoja-color">{{ tx.color }}</p>
      <div class="fila colores" role="radiogroup" aria-labelledby="hoja-color">
        @for (c of colores; track c.id) {
          <button
            type="button"
            class="color"
            role="radio"
            [class.elegido]="color() === c.id"
            [style.background]="c.hex"
            [attr.aria-checked]="color() === c.id"
            [attr.tabindex]="color() === c.id ? 0 : -1"
            [attr.aria-label]="c.nombre + (colorOcupado() === c.id ? tx.ocupadoEtiqueta : '')"
            [disabled]="colorOcupado() === c.id"
            (click)="color.set(c.id)"
            (keydown)="flecha($event)"
          ></button>
        }
      </div>

      @if (aviso(); as a) {
        <p class="c-nota aviso" role="status">{{ a }}</p>
      }
      <button type="button" class="listo" (click)="cerrar.emit()">{{ tx.listo }}</button>
    </div>
  `,
  styles: `
    :host { position: fixed; inset: 0; z-index: 40; display: flex; flex-direction: column; justify-content: flex-end; }
    .fondo { position: absolute; inset: 0; background: rgb(0 0 0 / 60%); }
    .hoja {
      position: relative; display: flex; flex-direction: column; gap: 10px; max-height: 90dvh; overflow-y: auto;
      padding: 10px 16px calc(20px + env(safe-area-inset-bottom)); border-top: 3px solid var(--border-default);
      border-radius: 24px 24px 0 0; background: var(--color-navy-900);
    }
    @media (prefers-reduced-motion: no-preference) { .hoja { animation: sube var(--motion-base) ease-out both; } }
    @keyframes sube { from { transform: translateY(100%); } }
    .asa { align-self: center; width: 48px; height: 5px; border-radius: 3px; background: var(--color-navy-600); }
    .cabecera { display: flex; align-items: center; gap: 14px; }
    .cabecera app-avatar { flex: none; line-height: 0; }
    .quien { min-width: 0; }
    .quien p { margin: 0; }
    .quien .c-rotulo, .seccion { color: var(--text-secondary); }
    .nombre { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-transform: uppercase; }
    .seccion { margin: 6px 0 0; }
    .fila { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
    .opcion {
      display: grid; place-items: center; flex: 1; max-width: 42px; aspect-ratio: 1; padding: 0;
      border: 2px solid transparent; border-radius: 12px; background: var(--color-indigo-800); cursor: pointer;
    }
    .opcion.elegido { border-color: var(--color-gold-400); }
    .color { flex: 1; max-width: 26px; aspect-ratio: 1; padding: 0; border: 3px solid transparent; border-radius: 50%; cursor: pointer; }
    .color.elegido { border-color: #fff; box-shadow: 0 0 0 2px var(--color-indigo-900); }
    .opcion:disabled, .color:disabled { opacity: 0.3; cursor: not-allowed; }
    .opcion:disabled { filter: grayscale(0.8); }
    .aviso { margin: 0; color: var(--text-secondary); }
    .listo {
      min-height: 52px; margin-top: 4px; border: 0; border-radius: var(--radius-lg); color: var(--color-indigo-900);
      background: var(--efecto-oro); font: 400 28px/1 var(--fuente-titulo); cursor: pointer;
    }
    button:focus-visible { outline: 3px solid var(--color-cyan-400); outline-offset: 2px; }
  `,
})
export class HojaApariencia {
  readonly numero = input.required<number>();
  readonly nombre = input.required<string>();
  readonly avatar = model.required<AvatarId>();
  readonly color = model.required<ColorId>();
  /** Lo que el otro equipo ya eligió: no se puede repetir. */
  readonly avatarOcupado = input<AvatarId | null>(null);
  readonly colorOcupado = input<ColorId | null>(null);
  readonly cerrar = output<void>();

  protected readonly t = TEXTOS.staff;
  protected readonly tx = TEXTOS.staff.apariencia;
  protected readonly avatares = AVATARES;
  protected readonly colores = COLORES;
  protected readonly nombres = NOMBRES_AVATAR;
  protected readonly hex = computed(() => hexDeColor(this.color()));
  protected readonly aviso = computed(() => {
    const a = this.avatarOcupado();
    const c = COLORES.find((x) => x.id === this.colorOcupado());
    return this.tx.ocupados(a ? NOMBRES_AVATAR[a] : null, c?.nombre ?? null);
  });

  /** Flechas dentro de un radiogroup: pasa a la siguiente opción disponible y la elige (como un radio nativo). */
  protected flecha(e: KeyboardEvent) {
    const paso = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!paso) return;
    const grupo = (e.currentTarget as HTMLElement).closest('[role="radiogroup"]')!;
    const libres = [...grupo.querySelectorAll<HTMLButtonElement>('[role="radio"]:not(:disabled)')];
    const actual = libres.indexOf(document.activeElement as HTMLButtonElement);
    if (actual < 0) return;
    e.preventDefault();
    const siguiente = libres[(actual + paso + libres.length) % libres.length];
    siguiente.click();
    siguiente.focus();
  }
}
