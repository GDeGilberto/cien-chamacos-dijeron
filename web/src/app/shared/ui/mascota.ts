import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Avatar, AvatarEstado } from './avatar/avatar';

export type Gesto = 'feliz' | 'ay' | 'ladron' | 'celebra';

/** Gesto de la mascota -> estado del avatar (los cuatro gestos existen con el mismo nombre). */
const ESTADO_DE_GESTO: Record<Gesto, AvatarEstado> = {
  feliz: 'feliz',
  ay: 'ay',
  ladron: 'ladron',
  celebra: 'celebra',
};

/** Mascota del tablero (decorativa): el avatar «chamaco» en oro. Conserva la API `gesto` + `tamano`. */
@Component({
  selector: 'app-mascota',
  imports: [Avatar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-avatar avatar="chamaco" [estado]="estado()" [tamano]="tamano()" />`,
  styles: `:host { display: block; line-height: 0; }`,
})
export class Mascota {
  readonly gesto = input<Gesto>('feliz');
  readonly tamano = input(340);
  protected readonly estado = computed(() => ESTADO_DE_GESTO[this.gesto()]);
}
