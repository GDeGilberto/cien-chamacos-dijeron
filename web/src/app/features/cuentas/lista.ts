import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TEXTOS } from '../../core/textos';
import { Avatar } from '../../shared/ui/avatar/avatar';

/**
 * `/organizar`: PROVISIONAL. Aquí caerá la pantalla A3 del Figma (crear el juego con la cuenta) cuando el servidor sepa abrir
 * salas por cuenta. Mientras tanto solo confirma que la sesión quedó abierta.
 */
@Component({
  selector: 'app-cuenta-lista',
  imports: [RouterLink, Avatar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-theme': 'staff' },
  template: `
    <main>
      <app-avatar estado="feliz" [tamano]="110" />
      <h1 class="c-titulo">{{ t.titulo }}</h1>
      <p class="c-cuerpo apoyo">{{ t.apoyo }}</p>
      <a class="c-cuerpo enlace" routerLink="/">{{ volver }}</a>
    </main>
  `,
  styleUrl: './cuenta.scss',
})
export class PantallaCuentaLista {
  protected readonly t = TEXTOS.cuentas.lista;
  protected readonly volver = TEXTOS.cuentas.volver;
}
