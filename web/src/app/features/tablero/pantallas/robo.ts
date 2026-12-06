import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { VistaTablero } from '../../../core/contratos';
import { TEXTOS } from '../../../core/textos';
import { ContadorX } from '../../../shared/ui/contador-x';
import { Foquitos } from '../../../shared/ui/foquitos';
import { Logo } from '../../../shared/ui/logo';
import { Mascota } from '../../../shared/ui/mascota';
import { Reloj } from '../../../shared/ui/reloj';

/** P-TAB-17 Robo: el rival tiene una sola respuesta en 10 s. */
@Component({
  selector: 'app-robo-tablero',
  imports: [Foquitos, Logo, Mascota, ContadorX, Reloj],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-foquitos />
    <app-logo class="logo" version="placa" />
    <div class="cabeza">
      <p class="titulo">{{ t.robo }}</p>
      <app-mascota gesto="ladron" [tamano]="220" />
    </div>
    <p class="quien">{{ ladron().nombre }} · {{ t.unaSolaOportunidad }}</p>
    <div class="fila">
      <div class="banco">
        <p class="etiqueta">{{ t.bancoMasRespuesta }}</p>
        <p class="cifra">{{ comun().banco }}</p>
      </div>
      <div class="reloj">
        @if (!comun().modoManual && comun().reloj; as r) {
          <app-reloj [reloj]="r" variante="banner" />
        } @else {
          <span>{{ sinReloj }}</span>
        }
      </div>
      <div class="errores">
        <app-contador-x [xs]="3" />
        <p>{{ t.tresErrores(enControl().nombre.toUpperCase()) }}</p>
      </div>
    </div>
    @if (vista().pregunta; as p) {
      <p class="pregunta">{{ t.pregunta }}: {{ p.texto }}</p>
    }
  `,
  styles: `
    :host {
      position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 40px;
      background: radial-gradient(ellipse at 50% 30%, #5b1fa8 0%, #2a1060 40%, #0b0a3a 75%, #05041f 100%);
    }
    .logo { position: absolute; left: 40px; top: 40px; }
    .cabeza { display: flex; align-items: center; gap: 80px; }
    .titulo { font: 400 260px/1 var(--fuente-titulo); background: var(--efecto-oro); -webkit-background-clip: text; background-clip: text; color: transparent; filter: drop-shadow(0 8px 0 #3a1a00); }
    .quien { font: 400 56px/1.15 var(--fuente-titulo); text-transform: uppercase; }
    .fila { display: flex; align-items: center; gap: 50px; }
    .banco {
      display: flex; flex-direction: column; align-items: center; justify-content: center; width: 490px; height: 340px; border: 5px solid var(--color-gold-300);
      border-radius: 170px; color: var(--color-indigo-900); background: var(--efecto-oro); box-shadow: 0 8px 0 var(--efecto-oro-sombra);
    }
    .etiqueta { font: 700 28px/1.2 var(--fuente-texto); }
    .cifra { font: 400 150px/1.05 var(--fuente-titulo); }
    .reloj {
      display: grid; place-items: center; width: 420px; height: 320px; border: 5px solid #fff; border-radius: 24px; background: var(--efecto-x);
      box-shadow: 0 8px 0 #5a0010; font: 400 44px/1 var(--fuente-titulo);
    }
    .reloj ::ng-deep .cifra { font-size: 170px !important; color: #fff !important; }
    .errores { display: flex; flex-direction: column; align-items: center; gap: 16px; font: 700 28px/1.2 var(--fuente-texto); }
    .pregunta { font: 400 44px/1.2 var(--fuente-titulo); text-transform: uppercase; }
  `,
})
export class RoboTablero {
  readonly vista = input.required<VistaTablero>();
  protected readonly t = TEXTOS.tablero;
  protected readonly sinReloj = '—';
  protected readonly comun = computed(() => this.vista().comun);
  protected readonly enControl = computed(() => (this.comun().a.enControl ? this.comun().a : this.comun().b));
  protected readonly ladron = computed(() => (this.comun().a.enControl ? this.comun().b : this.comun().a));
}
