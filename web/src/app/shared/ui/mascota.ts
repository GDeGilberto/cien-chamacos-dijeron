import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type Gesto = 'feliz' | 'ay' | 'ladron' | 'celebra';

/** Mascota del tablero (decorativa). */
@Component({
  selector: 'app-mascota',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<img [src]="src()" alt="" [width]="tamano()" [height]="tamano()" />`,
  styles: `:host { display: block; line-height: 0; } img { display: block; }`,
})
export class Mascota {
  readonly gesto = input<Gesto>('feliz');
  readonly tamano = input(340);
  protected readonly src = computed(() => `/assets/mascota-${this.gesto()}.svg`);
}
