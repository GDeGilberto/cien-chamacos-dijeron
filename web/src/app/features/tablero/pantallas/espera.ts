import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TEXTOS } from '../../../core/textos';
import { Foquitos } from '../../../shared/ui/foquitos';
import { Logo } from '../../../shared/ui/logo';
import { Avatar } from '../../../shared/ui/avatar/avatar';

/** P-TAB-01 Preparando (conectando / sin vista) y P-TAB-03 Bienvenida (sin partida todavía). */
@Component({
  selector: 'app-espera-tablero',
  imports: [Avatar, Foquitos, Logo],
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
    <app-avatar class="mascota" avatar="chamaco" estado="feliz" [tamano]="340" />
    @if (modo() === 'bienvenida') {
      <a class="creditos" href="/creditos">{{ creditos }}</a>
    }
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
    .creditos { position: absolute; right: 48px; bottom: 28px; font: 600 24px/1 var(--fuente-texto); color: var(--color-blue-200); opacity: 0.7; text-decoration: underline; }
    .mascota { display: block; line-height: 0; position: absolute; left: 1380px; top: 600px; animation: salta 1.6s ease-in-out infinite; }
    .titulo { animation: entra 0.9s cubic-bezier(0.2, 0.8, 0.3, 1.2) both; }
    .placa { animation: brilla 2.4s ease-in-out infinite; }
    @keyframes salta { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-26px); } }
    @keyframes entra { from { opacity: 0; transform: scale(0.8); } to { opacity: 1; transform: scale(1); } }
    @keyframes brilla { 0%, 100% { filter: brightness(1); } 50% { filter: brightness(1.18) drop-shadow(0 0 18px rgb(255 198 46 / 70%)); } }
  `,
})
export class EsperaTablero {
  readonly modo = input<'preparando' | 'bienvenida' | 'agotadas'>('preparando');
  protected readonly t = TEXTOS.tablero;
  protected readonly marca = TEXTOS.marca;
  protected readonly creditos = TEXTOS.musica.creditos;
}
