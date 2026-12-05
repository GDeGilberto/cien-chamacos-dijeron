import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { VistaTablero } from '../../../core/contratos';
import { TEXTOS } from '../../../core/textos';
import { Foquitos } from '../../../shared/ui/foquitos';
import { Logo } from '../../../shared/ui/logo';

/**
 * Pantalla "Reglas" (fase Preparando con ronda 0, D-28). No hay diseño en Figma:
 * se arma con las piezas de P-TAB-06 (placa, tarjetas con borde y sombra, Anton + Nunito).
 */
@Component({
  selector: 'app-reglas-tablero',
  imports: [Foquitos, Logo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-foquitos />
    <app-logo class="logo" version="placa" />
    <p class="titulo">{{ t.reglasTitulo }}</p>
    <ol class="reglas">
      @for (r of t.reglas; track r.titulo) {
        <li>
          <span class="num">{{ $index + 1 }}</span>
          <p class="r-titulo">{{ r.titulo }}</p>
          <p class="r-texto">{{ r.texto }}</p>
        </li>
      }
    </ol>
    <p class="equipos">
      <span class="a">{{ vista().comun.a.nombre }}</span> {{ t.vs }} <span class="b">{{ vista().comun.b.nombre }}</span>
    </p>
  `,
  styles: `
    :host { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 40px; }
    .logo { position: absolute; left: 40px; top: 40px; }
    .titulo { font: 400 120px/1.1 var(--fuente-titulo); color: var(--color-gold-500); }
    .reglas { display: grid; grid-template-columns: repeat(4, 380px); gap: 28px; margin: 0; padding: 0; list-style: none; }
    li {
      display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 70px 24px 30px; position: relative;
      border: 4px solid var(--color-blue-400); border-radius: 24px; background: var(--efecto-pregunta); box-shadow: 0 8px 0 #0a0640; text-align: center;
    }
    .num {
      position: absolute; top: -40px; display: grid; place-items: center; width: 90px; height: 90px; border-radius: 50%;
      font: 400 56px/1 var(--fuente-titulo); color: var(--color-indigo-900); background: var(--efecto-oro); box-shadow: 0 6px 0 var(--efecto-oro-sombra);
    }
    .r-titulo { font: 400 48px/1.15 var(--fuente-titulo); color: #fff; }
    .r-texto { font: 700 28px/1.35 var(--fuente-texto); color: var(--color-blue-200); }
    .equipos { font: 400 52px/1.2 var(--fuente-titulo); color: var(--color-blue-200); text-transform: uppercase; }
    .a { color: #ff9a4a; }
    .b { color: #2fd2c0; }
  `,
})
export class ReglasTablero {
  readonly vista = input.required<VistaTablero>();
  protected readonly t = TEXTOS.tablero;
}
