import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { CasillaVista, VistaTablero } from '../../../core/contratos';
import { TEXTOS } from '../../../core/textos';
import { Casilla } from '../../../shared/ui/casilla';
import { ContadorX } from '../../../shared/ui/contador-x';
import { Foquitos } from '../../../shared/ui/foquitos';
import { Logo } from '../../../shared/ui/logo';
import { Marcador } from '../../../shared/ui/marcador';
import { Mascota } from '../../../shared/ui/mascota';
import { PildoraRonda } from '../../../shared/ui/pildora-ronda';
import { Reloj } from '../../../shared/ui/reloj';

/** P-TAB-14 Ronda en juego, P-TAB-15 con reloj de 5 s y P-TAB-16 X (encima, 2 s al marcar). */
@Component({
  selector: 'app-ronda-tablero',
  imports: [Foquitos, Logo, PildoraRonda, ContadorX, Casilla, Marcador, Reloj, Mascota],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ronda.html',
  styleUrl: './ronda.scss',
})
export class RondaTablero {
  readonly vista = input.required<VistaTablero>();
  /** Número de X recién marcada (0 = no mostrar la X gigante). */
  readonly xReciente = input(0);

  protected readonly t = TEXTOS.tablero;
  protected readonly comun = computed(() => this.vista().comun);
  /** Intercaladas como en Figma: 1, 3, 5 a la izquierda y 2, 4, 6 a la derecha. */
  protected readonly columnas = computed((): [CasillaVista[], CasillaVista[]] => {
    const c = this.vista().casillas;
    return [c.filter((_, i) => i % 2 === 0), c.filter((_, i) => i % 2 === 1)];
  });
  protected readonly filas = computed(() => Math.ceil(this.vista().casillas.length / 2));
  protected readonly bancoBase = computed(() => {
    const m = this.comun().ronda?.multiplicador ?? 1;
    return Math.round(this.comun().banco / m);
  });
  protected readonly equipoEnControl = computed(() => {
    const c = this.comun();
    return c.a.enControl ? c.a : c.b.enControl ? c.b : null;
  });
  protected readonly xs = computed(() => Array.from({ length: this.xReciente() }, (_, i) => i));
}
