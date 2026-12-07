import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Equipo } from '../../core/contratos';
import { TEXTOS } from '../../core/textos';
import { Marcador } from '../../shared/ui/marcador';
import { AccionesStaff } from './acciones-staff';

/**
 * Marcador de los dos equipos (salvo en modo compacta) y la pregunta, siempre visible: el staff la lee en voz alta.
 * El ojo ya no oculta nada aquí: muestra u oculta la pregunta EN EL TABLERO durante el cara a cara y el desempate (D-45).
 */
@Component({
  selector: 'app-cabecera-staff',
  imports: [Marcador],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (acciones.comun(); as c) {
      @if (!compacta() || conMarcador()) {
      <div class="marcador">
        <app-marcador [equipo]="c.a" lado="A" variante="celular" [apagado]="apagado()" [turno]="activo() === 'A'" [atenuado]="activo() === 'B'" />
        <app-marcador [equipo]="c.b" lado="B" variante="celular" [apagado]="apagado()" [turno]="activo() === 'B'" [atenuado]="activo() === 'A'" />
      </div>
      }
      @if (acciones.vista()?.pregunta; as p) {
        <div class="pregunta" [class.compacta]="compacta()" [class.grande]="grande() || enorme()" [class.enorme]="enorme()">
          <p class="texto" data-testid="pregunta-staff">{{ p.texto }}</p>
          @if (ojo() && acciones.puede('AlternarPreguntaEnTablero')) {
            <button
              type="button"
              class="ojo"
              role="switch"
              data-testid="ojo-pregunta"
              [class.activo]="enTablero()"
              [attr.aria-label]="t.preguntaOjo"
              [attr.aria-checked]="enTablero()"
              [attr.aria-pressed]="enTablero()"
              [disabled]="acciones.deshabilitado('AlternarPreguntaEnTablero')"
              (click)="acciones.enviar('AlternarPreguntaEnTablero', {})"
            >
              <span class="icono" aria-hidden="true"><img src="/assets/iconos/ojo.svg" alt="" width="22" height="22" /></span>
              <span class="c-rotulo" data-testid="ojo-estado">{{ enTablero() ? t.preguntaVisible : t.preguntaOculta }}</span>
            </button>
          }
        </div>
      }
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 8px; }
    .marcador { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .pregunta { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px 4px; border-radius: 12px; background: var(--color-navy-800); }
    .texto { font: 400 24px/1.15 var(--fuente-titulo); text-transform: uppercase; color: var(--text-primary); overflow-wrap: anywhere; }
    .pregunta.grande { padding: 14px 14px 6px; border: 3px solid var(--color-gold-500); }
    .pregunta.grande .texto { font-size: 26px; line-height: 1.1; text-align: center; color: #fff; }
    .pregunta.enorme .texto { font-size: 28px; line-height: 1.1; }
    .pregunta.compacta.grande .texto { font-size: 22px; line-height: 1.12; }
    .pregunta.compacta { padding-top: 8px; }
    .pregunta.compacta:not(.grande) .texto { font-size: 22px; line-height: 1.12; }
    .ojo { display: flex; align-items: center; gap: 8px; align-self: flex-start; min-height: 44px; padding: 0 8px 0 0; border: 0; background: none; color: var(--text-secondary); cursor: pointer; touch-action: manipulation; }
    .ojo:disabled { cursor: default; opacity: 0.6; }
    .ojo.activo { color: var(--text-success); }
    .icono { position: relative; display: grid; place-items: center; width: 44px; height: 44px; border-radius: 50%; }
    .ojo:not(.activo) .icono::after { content: ''; position: absolute; width: 30px; height: 3px; border-radius: 2px; background: currentColor; transform: rotate(-45deg); }
    .ojo.activo .icono { background: rgb(0 0 0 / 0.25); }
    .grande .ojo { align-self: center; }
  `,
})
export class CabeceraStaff {
  protected readonly acciones = inject(AccionesStaff);
  protected readonly t = TEXTOS.staff;
  readonly apagado = input(false);
  /** Sin marcador: solo la fila de la pregunta (cara a cara, donde el espacio vertical escasea). */
  readonly compacta = input(false);
  /** Muestra las tarjetas de equipo aunque la cabecera sea compacta (cara a cara con alguien respondiendo). */
  readonly conMarcador = input(false);
  /** Equipo que actúa ahora, cuando la pantalla lo sabe mejor que la fase (p. ej. contesta el rival en el cara a cara). */
  readonly equipoActivo = input<Equipo | null | undefined>(undefined);
  /** Pregunta protagonista: letra grande y marco, para cuando el staff la lee en voz alta (no hay presentador). */
  readonly grande = input(false);
  /** Todavía más grande: la pregunta es lo principal de la pantalla (cara a cara, antes de marcar quién fue primero). */
  readonly enorme = input(false);
  /** Muestra el ojo (solo en las dos pantallas del cara a cara: ¿quién fue primero? y registrar respuesta; D-45). */
  readonly ojo = input(false);
  /** D-45: si el tablero muestra ahora la pregunta. */
  protected readonly enTablero = computed(() => this.acciones.vista()?.preguntaEnTablero ?? false);
  /**
   * Equipo que actua ahora (el otro se ve en gris): en el robo, el ladron; en el cara a cara, el del boton;
   * en el resto, el que tiene el control. Sin equipo claro (p. ej. elegir control) ninguno se atenua.
   */
  protected readonly activo = computed<Equipo | null>(() => {
    const c = this.acciones.comun();
    if (!c) return null;
    const explicito = this.equipoActivo();
    if (explicito !== undefined) return explicito;
    if (c.fase === 'Robo') return c.a.enControl ? 'B' : c.b.enControl ? 'A' : null;
    if (c.fase === 'CaraACara' || c.fase === 'Desempate') return c.primeroEnCara;
    return c.a.enControl ? 'A' : c.b.enControl ? 'B' : null;
  });
}
