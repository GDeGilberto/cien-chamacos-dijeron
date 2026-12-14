import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Sesion } from '../../core/api-juego';
import { TEXTOS } from '../../core/textos';
import { Dialogo } from './dialogo';

/** «Salir» del árbitro y del presentador (R-SAL-09): confirma, cierra la sesión de este aparato y vuelve a la portada. */
@Component({
  selector: 'app-salir',
  imports: [Dialogo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" class="abrir c-rotulo" [attr.aria-label]="compacto() ? t.boton : null" (click)="preguntando.set(true)">
      @if (!compacto()) {
        {{ t.boton }}
      }
      <span aria-hidden="true">✕</span>
    </button>

    @if (preguntando()) {
      <div class="velo">
        <div class="modal" appDialogo (cerrar)="preguntando.set(false)" role="alertdialog" aria-modal="true" aria-labelledby="salir-titulo" aria-describedby="salir-detalle">
          <p id="salir-titulo" class="c-subtitulo">{{ t.titulo }}</p>
          <p id="salir-detalle" class="c-cuerpo">{{ sesion.conectoPantalla() ? t.detalleConPantalla : t.detalle }}</p>
          <button type="button" class="opcion seguir" (click)="preguntando.set(false)">{{ t.seguir }}</button>
          <button type="button" class="opcion" [disabled]="saliendo()" (click)="salir()">{{ t.si }}</button>
        </div>
      </div>
    }
  `,
  styles: `
    .abrir { min-width: 44px; min-height: 44px; padding: 0 4px; border: 0; background: none; color: var(--text-secondary); text-decoration: underline; white-space: nowrap; cursor: pointer; }
    .velo { position: fixed; inset: 0; z-index: 40; display: grid; place-items: center; padding: 16px; background: rgb(0 0 0 / 70%); }
    .modal { display: flex; flex-direction: column; gap: 12px; width: min(100%, 440px); padding: 18px 16px; border: 3px solid var(--color-gold-500); border-radius: 18px; background: var(--bg-base); color: var(--text-primary); text-align: center; }
    .opcion { min-height: 56px; border: 2px solid var(--border-default); border-radius: var(--radius-lg); background: var(--bg-surface); color: var(--text-primary); font: 400 22px/1 var(--fuente-titulo); cursor: pointer; }
    .seguir { border-color: var(--color-gold-500); background: var(--color-gold-500); color: var(--color-indigo-900); }
  `,
})
export class Salir {
  protected readonly sesion = inject(Sesion);
  private readonly router = inject(Router);
  /** Cuando la cabecera va llena queda solo la «✕»; el lector de pantalla sigue oyendo «Salir». */
  readonly compacto = input(false);
  protected readonly t = TEXTOS.salir;
  protected readonly preguntando = signal(false);
  protected readonly saliendo = signal(false);

  protected async salir() {
    this.saliendo.set(true);
    await this.sesion.salir();
    // replaceUrl: «atrás» no regresa a una pantalla cuya sesión ya se cerró.
    await this.router.navigate(['/'], { replaceUrl: true, queryParamsHandling: 'preserve' });
  }
}
