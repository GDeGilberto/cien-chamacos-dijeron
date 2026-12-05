import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TEXTOS } from '../../../core/textos';
import { Foquitos } from '../../../shared/ui/foquitos';
import { Logo } from '../../../shared/ui/logo';
import { Mascota } from '../../../shared/ui/mascota';

/** P-TAB-01 Preparando (conectando / sin vista) y P-TAB-03 Bienvenida (sin partida todavía). */
@Component({
  selector: 'app-espera-tablero',
  imports: [Foquitos, Logo, Mascota],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-foquitos />
    <app-logo />
    @switch (modo()) {
      @case ('bienvenida') {
        <p class="antetitulo">{{ t.bienvenidosA }}</p>
        <p class="titulo">{{ marca.evento }}</p>
        <p class="placa">{{ t.esperandoStaff }}</p>
      }
      @case ('agotadas') {
        <p class="antetitulo">{{ t.preparando }}</p>
        <p class="titulo">{{ t.unMomento }}</p>
        <p class="detalle">{{ t.preguntasAgotadas }}</p>
      }
      @default {
        <p class="antetitulo">{{ t.preparando }}</p>
        <p class="titulo">{{ t.unMomento }}</p>
        <p class="detalle">{{ t.configurando }}</p>
      }
    }
    <app-mascota class="mascota" gesto="feliz" [tamano]="340" />
  `,
  styles: `
    :host { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 30px; padding: 90px 120px 70px; }
    .antetitulo { font: 700 44px/1.2 var(--fuente-texto); color: var(--color-blue-200); }
    .titulo { font: 400 130px/1.1 var(--fuente-titulo); color: #fff; text-align: center; }
    .detalle { font: 600 32px/1.3 var(--fuente-texto); color: var(--color-blue-200); }
    .placa {
      padding: 18px 80px; border-radius: 18px; font: 400 60px/1.2 var(--fuente-titulo); color: var(--color-indigo-900);
      background: var(--efecto-oro); box-shadow: 0 8px 0 var(--efecto-oro-sombra);
    }
    .mascota { position: absolute; left: 1380px; top: 600px; }
  `,
})
export class EsperaTablero {
  readonly modo = input<'preparando' | 'bienvenida' | 'agotadas'>('preparando');
  protected readonly t = TEXTOS.tablero;
  protected readonly marca = TEXTOS.marca;
}
