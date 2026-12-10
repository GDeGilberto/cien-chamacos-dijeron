import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { CasillaVista, Equipo, VistaTablero } from '../../../core/contratos';
import { TEXTOS } from '../../../core/textos';
import { AvatarEquipo } from '../../../shared/ui/avatar-equipo';
import { Casilla } from '../../../shared/ui/casilla';
import { etiquetaDeCiclo } from '../../../shared/ui/intentos';
import { Foquitos } from '../../../shared/ui/foquitos';
import { PildoraRonda } from '../../../shared/ui/pildora-ronda';
import { Reloj } from '../../../shared/ui/reloj';

/**
 * P-TAB-08 a P-TAB-13: cara a cara (y el duelo del desempate); P-TAB-39 y P-TAB-40: muerte súbita (R-CAC-13).
 * La pregunta solo aparece si el staff la muestra con el ojo de su celular (D-45); mientras tanto llega null y se ve la caja
 * "? ? ? ?" con "lee la pregunta".
 */
@Component({
  selector: 'app-cara-a-cara-tablero',
  imports: [AvatarEquipo, Foquitos, PildoraRonda, Casilla, Reloj],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cara-a-cara.html',
  styleUrl: './cara-a-cara.scss',
})
export class CaraACaraTablero {
  readonly vista = input.required<VistaTablero>();
  /** Transición de P-TAB-13: el equipo que se quedó con el control. */
  readonly controlGanado = input<Equipo | null>(null);

  protected readonly t = TEXTOS.tablero;
  protected readonly comun = computed(() => this.vista().comun);
  protected readonly desempate = computed(() => this.comun().fase === 'Desempate');
  /** Muerte súbita: el equipo que habla va a color y el otro en gris. El tablero nunca muestra ciclos (P-TAB-39). */
  protected readonly muerteSubita = computed(() => this.comun().muerteSubita);
  /** "PREGUNTA 1 DE 2" en el desempate; en la ronda ya no hay ciclos (D-46). */
  protected readonly ciclo = computed(() => (this.desempate() ? etiquetaDeCiclo(this.comun()) : null));
  /** Mitad y mitad: 1-3 a la izquierda, 4-6 a la derecha (como en Figma). */
  protected readonly columnas = computed((): [CasillaVista[], CasillaVista[]] => {
    const c = this.vista().casillas;
    const mitad = Math.ceil(c.length / 2);
    return [c.slice(0, mitad), c.slice(mitad)];
  });
  /**
   * Quién responde ahora. Antes de la muerte súbita el servidor no manda `habla`: si ya hubo un intento en el duelo
   * (acierto o «No está»), le toca al rival del que ganó el botón.
   */
  private readonly habla = computed<Equipo | null>(() => {
    const c = this.comun();
    if (c.muerteSubita) return c.muerteSubita.habla;
    const primero = c.primeroEnCara;
    if (!primero) return null;
    return c.intentos.length > 0 ? (primero === 'A' ? 'B' : 'A') : primero;
  });
  protected readonly destacado = computed<Equipo | null>(() => this.controlGanado() ?? this.habla());

  /**
   * El equipo que NO tiene el botón/control se ve atenuado en gris (el banner ya dice quién ganó, no depende del color).
   * Sin ganador (o en Sorteo y empate de botones) ninguno se atenúa.
   */
  protected readonly atenuado = computed<Equipo | null>(() => {
    const d = this.destacado();
    return d ? (d === 'A' ? 'B' : 'A') : null;
  });

  protected readonly banner = computed(() => {
    const c = this.comun();
    const ganado = this.controlGanado();
    if (ganado) return { texto: this.t.seQuedanControl(this.nombre(ganado).toUpperCase()), reloj: false, exito: true };
    // Sorteo (R-DES-03, H-04): la vista no trae el paso, pero el servidor avisa "¡Volado!" al tablero solo en ese paso.
    if (this.vista().aviso?.startsWith('¡Volado')) return { texto: this.t.sorteo, reloj: false, exito: false };
    const ms = c.muerteSubita;
    if (ms) {
      const habla = this.hablaMuerteSubita(ms.habla);
      return c.reloj
        ? { texto: this.t.responde(habla) + ' ·', reloj: true, exito: false }
        : { texto: this.t.responde(habla), reloj: false, exito: false };
    }
    if (!c.primeroEnCara) return null;
    const primero = c.primeroEnCara;
    const responde = this.habla() ?? primero;
    const jugador = (responde === 'A' ? c.a : c.b).jugadorEnTurno ?? this.nombre(responde);
    if (c.reloj) return { texto: this.t.responde(jugador.toUpperCase()) + ' ·', reloj: true, exito: false };
    return { texto: this.t.ganaronBoton(this.nombre(primero).toUpperCase()), reloj: false, exito: false };
  });

  private hablaMuerteSubita(e: Equipo): string {
    const c = this.comun();
    return ((e === 'A' ? c.a : c.b).jugadorEnTurno ?? this.nombre(e)).toUpperCase();
  }

  protected nombre(e: Equipo): string {
    return (e === 'A' ? this.comun().a : this.comun().b).nombre;
  }
}
