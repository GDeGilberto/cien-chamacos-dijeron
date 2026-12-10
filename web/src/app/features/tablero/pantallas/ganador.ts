import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { VistaTablero } from '../../../core/contratos';
import { TEXTOS } from '../../../core/textos';
import { Foquitos } from '../../../shared/ui/foquitos';
import { Logo } from '../../../shared/ui/logo';
import { Mascota } from '../../../shared/ui/mascota';

const COLORES = ['#ffc62e', '#ff3b4e', '#2ee59d', '#38d6ff', '#e4247c', '#ff9f1c'];

/** P-TAB-20 Ganador (confeti y marcador final). También "partida terminada" si se abandonó. */
@Component({
  selector: 'app-ganador-tablero',
  imports: [Foquitos, Logo, Mascota],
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
