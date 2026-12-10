import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Equipo, VistaTablero } from '../../../core/contratos';
import { TEXTOS } from '../../../core/textos';
import { AvatarEquipo } from '../../../shared/ui/avatar-equipo';
import { ContadorX } from '../../../shared/ui/contador-x';
import { Foquitos } from '../../../shared/ui/foquitos';
import { Logo } from '../../../shared/ui/logo';
import { Reloj } from '../../../shared/ui/reloj';
import { RejillaRespuestas } from './rejilla-respuestas';

/**
 * P-TAB-17 Robo: el rival tiene una sola respuesta en 10 s. Conserva el dramatismo (¡ROBO!, mascota, reloj rojo)
 * pero deja ver el tablero: las respuestas reveladas se quedan con su texto y las demás siguen ocultas.
 */
@Component({
  selector: 'app-robo-tablero',
  imports: [Foquitos, Logo, AvatarEquipo, ContadorX, Reloj, RejillaRespuestas],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-foquitos />
    <div class="franja">
      <app-logo class="logo" version="placa" />
      <div class="cabeza">
        <p class="titulo">{{ t.robo }}</p>
        <app-avatar-equipo [equipo]="ladron()" [lado]="ladronLado()" [tamano]="190" estado="ladron" />
      </div>
      @if (!comun().modoManual && comun().reloj; as r) {
        <div class="reloj">
          <app-reloj [reloj]="r" variante="banner" />
        </div>
      }
    </div>
    <p class="quien">{{ ladron().nombre }} · {{ t.unaSolaOportunidad }}</p>
    @if (vista().pregunta; as p) {
      <div class="pregunta">
        <p class="categoria">{{ p.categoria }}</p>
        <p class="texto">{{ p.texto }}</p>
      </div>
    }
    <app-rejilla-respuestas [casillas]="vista().casillas" [compacta]="true" [animar]="false" />
    <div class="pie">
      <div class="banco">
        <p class="etiqueta">{{ t.bancoMasRespuesta }}</p>
        <p class="cifra">{{ comun().banco }}</p>
      </div>
      <div class="errores">
        <app-contador-x [xs]="3" />
        <p>{{ t.tresErrores(enControl().nombre.toUpperCase()) }}</p>
      </div>
      <div class="marcador" aria-label="Marcador">
        <p class="eq a"><app-avatar-equipo class="av" [equipo]="comun().a" lado="A" [tamano]="80" /><span class="nombre">{{ comun().a.nombre }}</span><span class="pts">{{ comun().a.puntos }}</span></p>
        <p class="eq b"><app-avatar-equipo class="av" [equipo]="comun().b" lado="B" [tamano]="80" /><span class="nombre">{{ comun().b.nombre }}</span><span class="pts">{{ comun().b.puntos }}</span></p>
      </div>
    </div>
  `,
  styles: `
    :host {
      position: absolute; inset: 0; display: flex; flex-direction: column; gap: 10px; padding: 24px 56px 28px;
      background: radial-gradient(ellipse at 50% 30%, #5b1fa8 0%, #2a1060 40%, #0b0a3a 75%, #05041f 100%);
    }
    .franja { display: grid; flex: none; grid-template-columns: 1fr auto 1fr; align-items: center; height: 170px; }
    .logo { justify-self: start; align-self: start; }
    .cabeza { display: flex; align-items: center; gap: 36px; }
    .titulo { font: 400 130px/1.15 var(--fuente-titulo); background: var(--efecto-oro); -webkit-background-clip: text; background-clip: text; color: transparent; filter: drop-shadow(0 5px 0 #3a1a00); }
    .reloj {
      display: grid; place-items: center; justify-self: end; width: 330px; height: 150px; border: 5px solid #fff; border-radius: 24px;
      background: var(--efecto-x); box-shadow: 0 6px 0 #5a0010; font: 400 44px/1 var(--fuente-titulo);
    }
    .reloj ::ng-deep .cifra { font-size: 100px !important; line-height: 1 !important; color: #fff !important; }
    .quien { flex: none; text-align: center; font: 400 48px/1.2 var(--fuente-titulo); text-transform: uppercase; }
    /* Misma caja que la pregunta de la ronda y del cara a cara (borde dorado, fondo de pregunta, categoria + texto). */
    .pregunta {
      display: flex; flex: none; flex-direction: column; align-items: center; gap: 2px; padding: 8px 48px 10px;
      border: 5px solid var(--color-gold-500); border-radius: 24px; background: var(--efecto-pregunta); text-align: center;
    }
    .categoria { font: 700 24px/1.3 var(--fuente-texto); color: var(--color-gold-500); text-transform: uppercase; }
    .texto { font: 400 46px/1.15 var(--fuente-titulo); color: #fff; text-transform: uppercase; }
    .pie { display: flex; flex: none; align-items: center; justify-content: space-between; gap: 30px; height: 140px; margin-top: 6px; }
    .banco {
      display: flex; flex-direction: column; align-items: center; justify-content: center; width: 460px; height: 136px; border: 4px solid var(--color-gold-300);
      border-radius: 68px; color: var(--color-indigo-900); background: var(--efecto-oro); box-shadow: 0 6px 0 var(--efecto-oro-sombra);
    }
    .etiqueta { font: 700 24px/1.2 var(--fuente-texto); }
    .cifra { font: 400 90px/1.05 var(--fuente-titulo); }
    .errores { display: flex; align-items: center; gap: 20px; font: 700 28px/1.2 var(--fuente-texto); }
    .marcador { display: flex; flex-direction: column; gap: 8px; width: 520px; }
    .eq {
      display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 0 20px; height: 62px; border: 2px solid #fff;
      border-radius: 16px; color: #fff;
    }
    .a { background: var(--efecto-equipo-a); }
    .b { background: var(--efecto-equipo-b); }
    .av { flex: none; margin: -14px -2px -14px -8px; }
    .nombre { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 400 30px/1.35 var(--fuente-titulo); text-transform: uppercase; }
    .pts { flex: none; font: 400 44px/1.1 var(--fuente-titulo); }
  `,
})
export class RoboTablero {
  readonly vista = input.required<VistaTablero>();
  protected readonly t = TEXTOS.tablero;
  protected readonly comun = computed(() => this.vista().comun);
  protected readonly enControl = computed(() => (this.comun().a.enControl ? this.comun().a : this.comun().b));
  protected readonly ladronLado = computed<Equipo>(() => (this.comun().a.enControl ? 'B' : 'A'));
  protected readonly ladron = computed(() => (this.comun().a.enControl ? this.comun().b : this.comun().a));
}