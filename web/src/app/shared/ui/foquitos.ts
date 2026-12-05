import { ChangeDetectionStrategy, Component } from '@angular/core';

/** Fila de foquitos de la marquesina (parte de arriba del tablero). */
@Component({
  selector: 'app-foquitos',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<img src="/assets/foquitos.svg" alt="" width="1920" height="24" />`,
  styles: `:host { position: absolute; left: 0; top: 6px; width: 1920px; height: 24px; pointer-events: none; } img { display: block; }`,
})
export class Foquitos {}
