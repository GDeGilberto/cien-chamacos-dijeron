import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Equipo, VistaTablero } from '../../../core/contratos';
import { TEXTOS } from '../../../core/textos';
import { AvatarEquipo } from '../../../shared/ui/avatar-equipo';
import { ContadorX } from '../../../shared/ui/contador-x';
import { Foquitos } from '../../../shared/ui/foquitos';
import { Logo } from '../../../shared/ui/logo';
import { Marcador } from '../../../shared/ui/marcador';
import { PildoraRonda } from '../../../shared/ui/pildora-ronda';
import { Reloj } from '../../../shared/ui/reloj';
import { RejillaRespuestas } from './rejilla-respuestas';

/** P-TAB-14 Ronda en juego, P-TAB-15 con reloj de 5 s y P-TAB-16 X (encima, 2 s al marcar). */
@Component({
  selector: 'app-ronda-tablero',
  imports: [Foquitos, Logo, PildoraRonda, ContadorX, RejillaRespuestas, Marcador, Reloj, AvatarEquipo],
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
  protected readonly bancoBase = computed(() => {
    const m = this.comun().ronda?.multiplicador ?? 1;
    return Math.round(this.comun().banco / m);
  });
  protected readonly equipoEnControl = computed(() => {
    const c = this.comun();
    return c.a.enControl ? c.a : c.b.enControl ? c.b : null;
  });
  /** Pantalla de X grande: el equipo en control dice ay; el otro, espera. */
  protected estadoX(e: Equipo): 'ay' | 'espera' {
    const c = this.comun();
    return (e === 'A' ? c.a : c.b).enControl ? 'ay' : 'espera';
  }
  protected readonly xs = computed(() => Array.from({ length: this.xReciente() }, (_, i) => i));
}
