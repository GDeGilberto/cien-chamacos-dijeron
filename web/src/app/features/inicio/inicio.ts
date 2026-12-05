import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { esModoDemo } from '../../core/proveedores';
import { TEXTOS } from '../../core/textos';
import { Logo } from '../../shared/ui/logo';

/** `/`: elegir qué pantalla es este dispositivo. */
@Component({
  selector: 'app-inicio',
  imports: [RouterLink, Logo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-theme': 'staff' },
  template: `
    <main>
      <app-logo class="logo" />
      <h1 class="c-titulo">{{ t.titulo }}</h1>
      <nav>
        <a routerLink="/tablero" queryParamsHandling="preserve"><span class="c-subtitulo">{{ t.tablero }}</span><span class="c-cuerpo">{{ t.tableroDetalle }}</span></a>
        <a routerLink="/staff" queryParamsHandling="preserve"><span class="c-subtitulo">{{ t.staff }}</span><span class="c-cuerpo">{{ t.staffDetalle }}</span></a>
        <a routerLink="/presentador" queryParamsHandling="preserve"><span class="c-subtitulo">{{ t.presentador }}</span><span class="c-cuerpo">{{ t.presentadorDetalle }}</span></a>
      </nav>
      @if (demo) {
        <p class="c-nota demo">{{ t.demo }}</p>
      }
    </main>
  `,
  styles: `
    :host { display: block; min-height: 100dvh; background: var(--bg-base); color: var(--text-primary); }
    main { display: flex; flex-direction: column; align-items: center; gap: 24px; max-width: 480px; margin: 0 auto; padding: 32px 16px; }
    .logo { transform: scale(0.75); margin: -30px 0; }
    h1 { color: var(--text-accent); text-align: center; }
    nav { display: flex; flex-direction: column; gap: 12px; width: 100%; }
    a {
      display: flex; flex-direction: column; gap: 4px; min-height: 72px; padding: 14px 18px; border: 2px solid var(--border-default);
      border-radius: var(--radius-xl); background: var(--bg-surface); color: var(--text-primary); text-decoration: none;
    }
    a:hover { border-color: var(--color-gold-500); }
    a .c-cuerpo { color: var(--text-secondary); }
    .demo { color: var(--text-secondary); text-align: center; }
  `,
})
export class Inicio {
  protected readonly t = TEXTOS.inicio;
  protected readonly demo = esModoDemo();
}
