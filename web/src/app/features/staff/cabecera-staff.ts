import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { Marcador } from '../../shared/ui/marcador';
import { AccionesStaff } from './acciones-staff';

/** Marcador de los dos equipos (salvo en modo compacta) y la pregunta (se puede ocultar con el ojo). */
@Component({
  selector: 'app-cabecera-staff',
  imports: [Marcador],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (acciones.comun(); as c) {
      @if (!compacta()) {
      <div class="marcador">
        <app-marcador [equipo]="c.a" lado="A" variante="celular" [apagado]="apagado()" />
        <app-marcador [equipo]="c.b" lado="B" variante="celular" [apagado]="apagado()" />
      </div>
      }
      @if (acciones.vista()?.pregunta; as p) {
        <div class="pregunta" [class.compacta]="compacta()">
          <p class="c-cuerpo">{{ verPregunta() ? p.texto : '• • • • •' }}</p>
          <button type="button" class="ojo" [attr.aria-label]="verPregunta() ? 'Ocultar pregunta' : 'Ver pregunta'" [attr.aria-pressed]="!verPregunta()" (click)="verPregunta.set(!verPregunta())">
            <img src="/assets/iconos/ojo.svg" alt="" width="22" height="22" />
          </button>
        </div>
      }
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 8px; }
    .marcador { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .pregunta { display: flex; align-items: center; gap: 8px; padding: 0 0 0 12px; border-radius: 12px; background: var(--color-navy-800); }
    .pregunta p { flex: 1; padding: 8px 0; }
    .pregunta.compacta p { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; padding: 4px 0; line-height: 1.2; }
    .pregunta.compacta .ojo { width: 48px; height: 48px; }
    .ojo { display: grid; place-items: center; width: 48px; height: 48px; border: 0; background: none; cursor: pointer; }
  `,
})
export class CabeceraStaff {
  protected readonly acciones = inject(AccionesStaff);
  readonly apagado = input(false);
  /** Sin marcador: solo la fila de la pregunta (cara a cara, donde el espacio vertical escasea). */
  readonly compacta = input(false);
  protected readonly verPregunta = signal(true);
}
