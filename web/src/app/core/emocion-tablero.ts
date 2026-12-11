import { Injectable, inject, signal } from '@angular/core';
import { Equipo, VistaTablero } from './contratos';
import { emocionesDe } from './emocion-avatar';
import { EstadoAvatar, ServicioSonido } from './sonido/servicio-sonido';

/** Cuánto dura la reacción a un suceso antes de volver al estado de fondo. */
export const PULSO_MS = 2500;

/**
 * Estado de los avatares del tablero. La pantalla del tablero le pasa cada vista; los marcadores leen el estado de su equipo.
 * Cada vez que un avatar cambia a una emoción con sonido, lo reproduce (respeta «Silenciar tablero»).
 */
@Injectable({ providedIn: 'root' })
export class EmocionTablero {
  private readonly sonido = inject(ServicioSonido);
  private readonly _estado = signal<Record<Equipo, EstadoAvatar>>({ A: 'espera', B: 'espera' });
  private readonly temporizadores: Partial<Record<Equipo, ReturnType<typeof setTimeout>>> = {};
  private base: Record<Equipo, EstadoAvatar> = { A: 'espera', B: 'espera' };
  private previa: VistaTablero | null = null;

  readonly estado = this._estado.asReadonly();

  /** `completa`: es la vista de `Unirse` (tras reconectar); no se compara con la anterior, para no disparar lo ocurrido en la caída. */
  alVer(vista: VistaTablero | null, completa = false) {
    if (completa) this.previa = null;
    if (!vista) {
      this.previa = null;
      return;
    }
    const { base, pulso } = emocionesDe(this.previa, vista);
    this.previa = vista;
    const antesBase = this.base;
    this.base = base;
    for (const e of ['A', 'B'] as Equipo[]) {
      const nombreAvatar = (e === 'A' ? vista.comun.a : vista.comun.b).avatar;
      const reaccion = pulso[e];
      if (reaccion) {
        this.poner(e, reaccion, nombreAvatar);
        clearTimeout(this.temporizadores[e]);
        this.temporizadores[e] = setTimeout(() => {
          delete this.temporizadores[e];
          this.poner(e, this.base[e], nombreAvatar, false);
        }, PULSO_MS);
      } else if (base[e] !== antesBase[e] && !this.temporizadores[e]) {
        this.poner(e, base[e], nombreAvatar);
      }
      // Con un pulso en curso, el nuevo estado de fondo se aplica cuando termine.
    }
  }

  private poner(e: Equipo, estado: EstadoAvatar, avatar: string, sonar = true) {
    if (this._estado()[e] === estado) return;
    this._estado.update((s) => ({ ...s, [e]: estado }));
    if (sonar) this.sonido.emocion(estado, avatar);
  }

  destruir() {
    Object.values(this.temporizadores).forEach((t) => clearTimeout(t));
  }
}
