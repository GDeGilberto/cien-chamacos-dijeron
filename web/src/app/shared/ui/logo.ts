import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TEXTOS } from '../../core/textos';

/** Logo "marquesina de feria" (Figma 100:104). `placa` es la versión chica de la barra superior del tablero. */
@Component({
  selector: 'app-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (version() === 'placa') {
      <div class="placa-fila">
        <span class="placa">{{ textos.nombreCorto }}</span>
        @if (enVivo()) {
          <span class="en-vivo"><span class="punto" aria-hidden="true"></span>{{ textos.enVivo }}</span>
        }
      </div>
    } @else {
      <div class="marquesina" role="img" [attr.aria-label]="textos.logoAlt">
        <img class="foquitos" src="/assets/logo-foquitos.svg" alt="" width="417" height="219" />
        <div class="contenido" aria-hidden="true">
          <span class="boleto">100</span>
          <span class="chamacos">CHAMACOS</span>
          <span class="dijeron"><i></i>DIJERON<i></i></span>
        </div>
      </div>
    }
  `,
  styles: `
    :host { display: inline-block; }
    .marquesina {
      position: relative; width: 438px; height: 240px; border: 5px solid #ffc62e; border-radius: 21px;
      background: #1c1170; overflow: hidden;
    }
    .foquitos { position: absolute; left: 5px; top: 5px; width: 417px; height: 219px; }
    .contenido {
      position: absolute; inset: 33px 0 0; display: flex; flex-direction: column; align-items: center; gap: 4px;
    }
    .boleto {
      font: 400 26px/36px var(--fuente-titulo); color: #fff; background: #ff3b4e; border-radius: 4px;
      width: 85px; text-align: center; transform: rotate(4deg);
      mask: radial-gradient(circle 6.5px at 0 50%, #0000 98%, #000) left / 51% 100% no-repeat,
        radial-gradient(circle 6.5px at 100% 50%, #0000 98%, #000) right / 51% 100% no-repeat;
    }
    .chamacos {
      font: 400 83px/1 var(--fuente-titulo); background: linear-gradient(180deg, #ffe27a, #ff9f1c);
      -webkit-background-clip: text; background-clip: text; color: transparent;
      filter: drop-shadow(0 4px 0 #05041f);
    }
    .dijeron {
      display: flex; align-items: center; gap: 12px; font: 900 26px/1.2 var(--fuente-texto); letter-spacing: 5px; color: #fff;
    }
    .dijeron i { display: block; width: 47px; height: 3px; border-radius: 2px; background: #ffc62e; }
    .placa-fila { display: flex; align-items: center; gap: 10px; }
    .placa {
      font: 400 34px/1.35 var(--fuente-titulo); color: var(--color-indigo-900); background: var(--efecto-oro);
      padding: 2px 16px; border-radius: 12px; box-shadow: 0 4px 0 var(--efecto-oro-sombra);
    }
    .en-vivo {
      display: flex; align-items: center; gap: 8px; padding: 4px 14px; border-radius: 999px;
      background: var(--color-red-500); font: 700 28px/1.2 var(--fuente-texto); color: #fff;
    }
    .punto { width: 12px; height: 12px; border-radius: 50%; background: #fff; }
  `,
})
export class Logo {
  readonly version = input<'horizontal' | 'placa'>('horizontal');
  readonly enVivo = input(true);
  protected readonly textos = TEXTOS.marca;
}
