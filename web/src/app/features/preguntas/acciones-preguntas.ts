import { ChangeDetectionStrategy, Component, output } from '@angular/core';
import { TEXTOS } from '../../core/textos';
import { BotonStaff } from '../../shared/ui/boton-staff';
import { Dialogo } from '../../shared/ui/dialogo';

/** P-STF-53 Acciones de Preguntas (hoja inferior): importar, exportar y descargar la plantilla del CSV. */
@Component({
  selector: 'app-acciones-preguntas',
  imports: [BotonStaff, Dialogo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="fondo" aria-hidden="true" (click)="cerrar.emit()"></div>
    <div class="hoja" appDialogo (cerrar)="cerrar.emit()" role="dialog" aria-modal="true" aria-labelledby="acciones-titulo">
      <span class="asa" aria-hidden="true"></span>
      <h2 id="acciones-titulo" class="c-rotulo">{{ t.accionesTitulo }}</h2>
      <ul>
        <li>
          <button type="button" class="opcion c-cuerpo-grande" data-accion="importar" (click)="importar.emit()">{{ t.importar }}</button>
          <p class="c-nota ayuda">{{ t.importarAccion }}</p>
        </li>
        <li>
          <button type="button" class="opcion c-cuerpo-grande" data-accion="exportar" (click)="exportar.emit()">{{ t.exportar }}</button>
          <p class="c-nota ayuda">{{ t.exportarAccion }}</p>
        </li>
        <li>
          <button type="button" class="opcion c-cuerpo-grande" data-accion="plantilla" (click)="plantilla.emit()">{{ t.plantilla }}</button>
          <p class="c-nota ayuda">{{ t.plantillaAccion }}</p>
        </li>
      </ul>
      <app-boton-staff tipo="secundario" (pulsar)="cerrar.emit()">{{ t.cerrarAcciones }}</app-boton-staff>
    </div>
  `,
  styles: `
    :host {
      position: fixed;
      inset: 0;
      z-index: 40;
      display: flex;
      flex-direction: column;
      justify-content: flex-end;
    }
    .fondo {
      position: absolute;
      inset: 0;
      background: rgb(0 0 0 / 60%);
    }
    .hoja {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: 10px;
      max-height: 90dvh;
      overflow-y: auto;
      padding: 10px 16px calc(20px + env(safe-area-inset-bottom));
      border-top: 3px solid var(--border-default);
      border-radius: 24px 24px 0 0;
      background: var(--color-navy-900);
    }
    .asa {
      align-self: center;
      width: 48px;
      height: 5px;
      border-radius: 3px;
      background: var(--color-navy-600);
    }
    h2 {
      margin: 0;
      color: var(--text-secondary);
      text-align: center;
    }
    ul {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .opcion {
      display: flex;
      align-items: center;
      width: 100%;
      min-height: 56px;
      padding: 0 6px;
      border: 0;
      background: none;
      color: inherit;
      text-align: left;
      cursor: pointer;
    }
    .ayuda {
      margin: 0 0 6px;
      padding: 0 6px 10px;
      border-bottom: 1px solid var(--color-navy-800);
      color: var(--text-secondary);
    }
  `,
})
export class AccionesPreguntas {
  protected readonly t = TEXTOS.preguntas;
  readonly importar = output<void>();
  readonly exportar = output<void>();
  readonly plantilla = output<void>();
  readonly cerrar = output<void>();
}
