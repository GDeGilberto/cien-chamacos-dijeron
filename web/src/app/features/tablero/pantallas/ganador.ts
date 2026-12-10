import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Equipo, VistaTablero } from '../../../core/contratos';
import { TEXTOS } from '../../../core/textos';
import { Foquitos } from '../../../shared/ui/foquitos';
import { Logo } from '../../../shared/ui/logo';
import { AvatarEquipo } from '../../../shared/ui/avatar-equipo';

const COLORES = ['#ffc62e', '#ff3b4e', '#2ee59d', '#38d6ff', '#e4247c', '#ff9f1c'];

/** P-TAB-20 Ganador (confeti y marcador final). También "partida terminada" si se abandonó. */
@Component({
  selector: 'app-ganador-tablero',
  imports: [AvatarEquipo, Foquitos, Logo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ganador.html',
  styleUrl: './ganador.scss',
})
export class GanadorTablero {
  readonly vista = input.required<VistaTablero>();
  readonly abandonada = input(false);
  protected readonly t = TEXTOS.tablero;
  protected readonly creditos = TEXTOS.musica.creditos;
  protected readonly comun = computed(() => this.vista().comun);
  protected readonly ganador = computed(() => {
    const g = this.comun().ganador;
    return g === 'A' ? this.comun().a : g === 'B' ? this.comun().b : null;
  });
  /**
   * Ganador a la izquierda (360 px, celebra) y perdedor a la derecha (320 px, triste); su emoción sale de `EmocionTablero`.
   */
  protected readonly lados = computed(() => {
    const c = this.comun();
    const gana: Equipo = c.ganador ?? 'A';
    const eq = (l: Equipo) => (l === 'A' ? c.a : c.b);
    const otro: Equipo = gana === 'A' ? 'B' : 'A';
    return {
      izq: { equipo: eq(gana), lado: gana, tamano: 360 },
      der: { equipo: eq(otro), lado: otro, tamano: 320 },
    };
  });
  /** Confeti determinista (mismas posiciones en cada render). */
  protected readonly confeti = Array.from({ length: 48 }, (_, i) => ({
    x: (i * 397) % 1920,
    y: (i * 211) % 1040,
    retraso: (i * 173) % 3000,
    duracion: 3500 + ((i * 251) % 2500),
    giro: (i * 47) % 360,
    color: COLORES[i % COLORES.length],
  }));
}
