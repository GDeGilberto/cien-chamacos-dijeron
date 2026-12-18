import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { API_JUEGO, Sesion } from '../../core/api-juego';
import { AVATAR_POR_DEFECTO, AvatarId, COLOR_POR_DEFECTO, ColorId, hexDeColor } from '../../core/apariencia';
import { PartidaNueva } from '../../core/contratos';
import { MUSICA_POR_DEFECTO } from '../../core/musica';
import { TEXTOS } from '../../core/textos';
import { BotonStaff } from '../../shared/ui/boton-staff';
import { Avatar } from '../../shared/ui/avatar/avatar';
import { HojaApariencia } from './hoja-apariencia';
import { SelectorMusica } from './selector-musica';

const MULTIPLICADORES = [1, 2, 3];
const POR_DEFECTO = [1, 1, 2, 3];

export function integrantesDe(texto: string): string[] {
  return texto
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** P-STF-02 Nueva partida: nombres de equipos e integrantes y multiplicadores (POST /api/partidas). */
@Component({
  selector: 'app-crear-partida',
  imports: [FormsModule, RouterLink, BotonStaff, Avatar, HojaApariencia, SelectorMusica],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './crear-partida.html',
  styleUrl: './crear-partida.scss',
})
export class CrearPartida {
  private readonly api = inject(API_JUEGO);
  protected readonly t = TEXTOS.staff;
  protected readonly tm = TEXTOS.musica;
  /** Con un código de sala no se editan las preguntas de todos. */
  protected readonly verPreguntas = inject(Sesion).puedeVerPreguntas();
  readonly creada = output<string>();

  protected readonly nombreA = signal('');
  protected readonly nombreB = signal('');
  protected readonly integrantesA = signal('');
  protected readonly integrantesB = signal('');
  /** D-48: avatar y color de cada equipo; los equipos no pueden repetirlos. */
  protected readonly avatarA = signal<AvatarId>(AVATAR_POR_DEFECTO.A);
  protected readonly avatarB = signal<AvatarId>(AVATAR_POR_DEFECTO.B);
  protected readonly colorA = signal<ColorId>(COLOR_POR_DEFECTO.A);
  protected readonly colorB = signal<ColorId>(COLOR_POR_DEFECTO.B);
  /** Equipo (1 o 2) cuya hoja de avatar y color está abierta. */
  protected readonly apariencia = signal<1 | 2 | null>(null);
  protected readonly multiplicadores = signal<number[]>([...POR_DEFECTO]);
  /** D-43: la copia de preguntas de la partida se baraja al crearla. Activado por defecto. */
  protected readonly ordenAleatorio = signal(true);
  /** R-CAC-14, D-47: apagado por defecto; la muerte súbita sigue con la misma pregunta hasta que alguien acierte. */
  protected readonly cambiarPregunta = signal(false);
  protected readonly ciclosMuerteSubita = signal(2);
  /** D-49: id de la canción de la partida. */
  protected readonly musica = signal(MUSICA_POR_DEFECTO);
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);
  /** El servidor pide solo el nombre de cada equipo; los integrantes son opcionales (sin ellos responde el equipo). */
  protected readonly valido = computed(() => !!this.nombreA().trim() && !!this.nombreB().trim());

  protected readonly hex = hexDeColor;

  protected abrirApariencia(n: number) {
    this.apariencia.set(n === 2 ? 2 : 1);
  }

  protected cambiarRondas(delta: number) {
    this.multiplicadores.update((m) => {
      const n = Math.min(8, Math.max(1, m.length + delta));
      return n > m.length ? [...m, ...Array(n - m.length).fill(1)] : m.slice(0, n);
    });
  }

  protected cambiarCiclos(delta: number) {
    this.ciclosMuerteSubita.update((n) => Math.min(10, Math.max(1, n + delta)));
  }

  protected rotarMultiplicador(i: number) {
    this.multiplicadores.update((m) =>
      m.map((v, j) => (j === i ? MULTIPLICADORES[(MULTIPLICADORES.indexOf(v) + 1) % MULTIPLICADORES.length] : v)),
    );
  }

  protected async crear() {
    if (!this.valido() || this.enviando()) return;
    const nueva: PartidaNueva = {
      equipoA: { nombre: this.nombreA().trim(), integrantes: integrantesDe(this.integrantesA()), avatar: this.avatarA(), color: this.colorA() },
      equipoB: { nombre: this.nombreB().trim(), integrantes: integrantesDe(this.integrantesB()), avatar: this.avatarB(), color: this.colorB() },
      multiplicadores: this.multiplicadores(),
      ordenAleatorio: this.ordenAleatorio(),
      ...(this.musica() !== MUSICA_POR_DEFECTO ? { musica: this.musica() } : {}),
      ...(this.cambiarPregunta() ? { ciclosMuerteSubita: this.ciclosMuerteSubita() } : {}),
    };
    this.enviando.set(true);
    this.error.set(null);
    try {
      this.creada.emit(await this.api.crearPartida(nueva));
    } catch {
      this.error.set(this.t.errorCrear);
    } finally {
      this.enviando.set(false);
    }
  }
}
