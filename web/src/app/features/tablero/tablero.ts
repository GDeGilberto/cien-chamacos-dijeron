import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  OnInit,
  signal,
  untracked,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { ConexionJuego } from '../../core/conexion-juego';
import { Equipo, FalloVista, VistaTablero } from '../../core/contratos';
import { PROVEEDORES_CONEXION } from '../../core/proveedores';
import { SeguidorDePartida } from '../../core/seguidor-de-partida';
import { TEXTOS } from '../../core/textos';
import { EmocionTablero } from '../../core/emocion-tablero';
import { MusicaTablero } from '../../core/musica-tablero';
import { ServicioSonido } from '../../core/sonido/servicio-sonido';
import { Aviso } from '../../shared/ui/aviso';
import { Confeti } from '../../shared/ui/confeti';
import { ActivarSonido } from '../../shared/ui/activar-sonido';
import { ControlSonido } from '../../shared/ui/control-sonido';
import { LetreroReconectando } from '../../shared/ui/letrero-reconectando';
import { Escenario } from './escenario';
import { CaraACaraTablero } from './pantallas/cara-a-cara';
import { EmpateTablero } from './pantallas/empate';
import { EsperaTablero } from './pantallas/espera';
import { FalloTablero } from './pantallas/fallo';
import { FinRondaTablero } from './pantallas/fin-ronda';
import { GanadorTablero } from './pantallas/ganador';
import { InicioRondaTablero } from './pantallas/inicio-ronda';
import { PausaTablero } from './pantallas/pausa';
import { PresentacionTablero } from './pantallas/presentacion';
import { ReglasTablero } from './pantallas/reglas';
import { RoboTablero } from './pantallas/robo';
import { RondaTablero } from './pantallas/ronda';
import { SalirProyector } from './salir-proyector';
import { VigiaDelArbitro } from './vigia-del-arbitro';

export type PantallaDeTablero =
  | 'preparando'
  | 'bienvenida'
  | 'presentacion'
  | 'reglas'
  | 'inicio-ronda'
  | 'cara'
  | 'empate'
  | 'ronda'
  | 'robo'
  | 'fin'
  | 'ganador'
  | 'terminada'
  | 'agotadas';

const INICIO_RONDA_MS = 4000;
const CONTROL_MS = 3000;
const X_MS = 2200;
/** Tras tanto sin conexión sale el letrero central; antes (corte breve) solo la píldora de la esquina (D-51). */
export const SIN_CONEXION_LETRERO_MS = 3000;
/** R-DSH-04: el aviso de Deshacer dura 3 s. */
const DESHACER_MS = 3000;

/**
 * Avisos de la vista del tablero que ya cuenta la pantalla misma (fase, pausa, robo, ganador):
 * no se repiten en el letrero de abajo. Se muestran los anuncios ("¡Otra vez!", "Se deshizo…").
 */
const AVISOS_YA_EN_PANTALLA = [
  'Pausa',
  'Responde',
  '¡Robo',
  '¡Volado',
  'Un momento',
  '¡Ganan',
  'Partida terminada',
];

export function avisoParaLetrero(texto: string | null): string | null {
  if (!texto) return null;
  return AVISOS_YA_EN_PANTALLA.some((p) => texto.startsWith(p)) ? null : texto;
}

/** Qué pantalla de Figma corresponde a la vista (08 Estados y handoff). */
export function pantallaPara(vista: VistaTablero | null, sinPartida: boolean): PantallaDeTablero {
  if (!vista) return sinPartida ? 'bienvenida' : 'preparando';
  const c = vista.comun;
  switch (c.fase) {
    case 'Preparando':
      // ronda null = antes de EMPEZAR; ronda 0 = pantalla "Reglas" (D-28).
      return c.ronda?.numero === 0 ? 'reglas' : 'presentacion';
    case 'CaraACara':
      return 'cara';
    case 'Desempate':
      // La pregunta del cara a cara va al tablero solo si el staff la muestra (D-45): ya no avisa que arrancó el duelo.
      // El "¡Empate!" es la intro de cada pregunta de desempate; del ciclo 2 en adelante y en el sorteo ya se está en el duelo.
      return vista.pregunta || c.primeroEnCara || (c.ciclo ?? 1) > 1 || vista.aviso?.startsWith('¡Volado') ? 'cara' : 'empate';
    case 'Control':
      return 'ronda';
    case 'Robo':
      return 'robo';
    case 'FinRonda':
      return 'fin';
    case 'PreguntasAgotadas':
      return 'agotadas';
    case 'Terminada':
      return 'ganador';
    case 'Abandonada':
      return 'terminada';
  }
}

/** `/tablero`: proyector. Solo pantalla; nunca manda comandos ni recibe respuestas sin revelar. */
@Component({
  selector: 'app-tablero',
  imports: [
    Escenario,
    Aviso,
    ControlSonido,
    ActivarSonido,
    LetreroReconectando,
    Confeti,
    EsperaTablero,
    PresentacionTablero,
    ReglasTablero,
    InicioRondaTablero,
    CaraACaraTablero,
    EmpateTablero,
    RondaTablero,
    RoboTablero,
    FinRondaTablero,
    FalloTablero,
    GanadorTablero,
    PausaTablero,
    SalirProyector,
    VigiaDelArbitro,
  ],
  providers: [PROVEEDORES_CONEXION, SeguidorDePartida],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-theme': 'tablero' },
  templateUrl: './tablero.html',
  styles: `
    .aviso-abajo {
      position: absolute;
      left: 50%;
      bottom: 40px;
      transform: translateX(-50%);
      z-index: 20;
      max-width: 1500px;
    }
    .banner-reemplazada {
      display: flex;
      align-items: center;
      gap: 24px;
      p {
        margin: 0;
      }
      button {
        font: inherit;
        color: var(--color-indigo-900);
        background: var(--color-gold-500);
        border: 0;
        border-radius: 999px;
        padding: 6px 24px;
        cursor: pointer;
      }
    }
    .banner-conexion {
      position: absolute;
      top: 40px;
      right: 40px;
      z-index: 30;
      padding: 10px 24px;
      border: 3px solid var(--color-gold-500);
      border-radius: 999px;
      background: var(--color-indigo-900);
      font: 700 28px/1.2 var(--fuente-texto);
      color: var(--color-gold-500);
    }
  `,
})
export class PantallaTablero implements OnInit {
  protected readonly conexion = inject(ConexionJuego);
  protected readonly seguidor = inject(SeguidorDePartida);
  private readonly sonido = inject(ServicioSonido);
  private readonly musica = inject(MusicaTablero);
  private readonly emocion = inject(EmocionTablero);
  private readonly ruta = inject(ActivatedRoute);
  protected readonly t = TEXTOS.tablero;

  protected readonly vista = computed(() => this.conexion.vista<'Tablero'>());
  /** Vista cuyo "Se deshizo…" ya cumplió sus 3 s (R-DSH-04): el servidor lo conserva hasta la siguiente acción. */
  private readonly deshacerVencido = signal<VistaTablero | null>(null);
  protected readonly letrero = computed(() => {
    const v = this.vista();
    const texto = avisoParaLetrero(v?.aviso ?? null);
    return texto === this.t.seDeshizo && this.deshacerVencido() === v ? null : texto;
  });
  /** Lleva más de 3 s sin conexión: letrero central en vez de la píldora. */
  protected readonly sinConexionLarga = signal(false);
  protected readonly pantalla = computed(() =>
    pantallaPara(this.vista(), this.seguidor.partidaId() === ''),
  );

  /** Transiciones que la vista no trae como fase (P-TAB-07, P-TAB-13, P-TAB-16). */
  protected readonly inicioRonda = signal(false);
  protected readonly controlGanado = signal<Equipo | null>(null);
  protected readonly xReciente = signal(0);
  /** X grande de un fallo que el contador de turno no cubre: "No está" en el cara a cara o robo fallado (D-39). */
  protected readonly falloVisible = signal<FalloVista | null>(null);
  protected readonly falloEquipo = computed(() => {
    const f = this.falloVisible();
    const c = this.vista()?.comun;
    return f && c ? (f.equipo === 'A' ? c.a : c.b).nombre : '';
  });
  /** Marcador al entrar al fin de ronda, para saber a quién se le dio el banco (P-TAB-18). */
  protected readonly marcadorAlCerrar = signal<Record<Equipo, number> | null>(null);

  constructor() {
    let previa: VistaTablero | null = null;
    let entregasVistas = 0;
    // Id del último fallo ya visto, de esta partida. La primera vista (o la de otra partida) solo fija la base: no anima
    // un fallo viejo, y reconectar con el mismo id tampoco repite la X.
    let falloVisto: { partida: string; id: number } | null = null;
    const temporizadores: Partial<Record<string, ReturnType<typeof setTimeout>>> = {};
    const mostrar = (clave: string, fijar: () => void, quitar: () => void, ms: number) => {
      fijar();
      clearTimeout(temporizadores[clave]);
      temporizadores[clave] = setTimeout(quitar, ms);
    };
    inject(DestroyRef).onDestroy(() =>
      Object.values(temporizadores).forEach((t) => clearTimeout(t)),
    );
    // D-51: un corte breve solo muestra la píldora; pasados 3 s sin conexión, el letrero central.
    effect(() => {
      const sin = this.conexion.reconectando();
      untracked(() => {
        clearTimeout(temporizadores['sinConexion']);
        if (!sin) {
          this.sinConexionLarga.set(false);
          return;
        }
        temporizadores['sinConexion'] = setTimeout(() => this.sinConexionLarga.set(true), SIN_CONEXION_LETRERO_MS);
      });
    });
    // D-51: el staff ve si el sonido de esta PC está activo. Se avisa con cada cambio (y de nuevo al reconectar: ConexionJuego).
    effect(() => {
      const activo = this.sonido.listo();
      untracked(() => void this.conexion.informarSonido(activo));
    });
    // Cada vista nueva con "Se deshizo…" (otro Deshacer, o la misma tras reconectar) vuelve a contar 3 s.
    effect(() => {
      const v = this.vista();
      if (v?.aviso !== this.t.seDeshizo) return;
      untracked(() => {
        clearTimeout(temporizadores['deshacer']);
        temporizadores['deshacer'] = setTimeout(() => this.deshacerVencido.set(v), DESHACER_MS);
      });
    });
    effect(() => {
      const v = this.vista();
      const entregas = this.conexion.entregasCompletas();
      untracked(() => {
        const completa = entregas !== entregasVistas;
        entregasVistas = entregas;
        this.sonido.alVer(v, completa);
        this.musica.alVer(v);
        this.emocion.alVer(v, completa);
        if (!v) return;
        const antes = previa?.comun;
        const ahora = v.comun;
        if (
          ahora.ronda &&
          ahora.fase === 'CaraACara' &&
          antes?.ronda?.numero !== ahora.ronda.numero &&
          antes
        ) {
          mostrar(
            'ronda',
            () => this.inicioRonda.set(true),
            () => this.inicioRonda.set(false),
            INICIO_RONDA_MS,
          );
        }
        if (
          antes &&
          (antes.fase === 'CaraACara' || antes.fase === 'Desempate') &&
          ahora.fase === 'Control'
        ) {
          const equipo: Equipo = ahora.a.enControl ? 'A' : 'B';
          mostrar(
            'control',
            () => this.controlGanado.set(equipo),
            () => this.controlGanado.set(null),
            CONTROL_MS,
          );
        }
        if (antes && ahora.xs > antes.xs) {
          mostrar(
            'x',
            () => this.xReciente.set(ahora.xs),
            () => this.xReciente.set(0),
            X_MS,
          );
        }
        if (falloVisto?.partida !== ahora.partidaId) {
          falloVisto = { partida: ahora.partidaId, id: v.fallo?.id ?? 0 };
        } else if (v.fallo && v.fallo.id > falloVisto.id) {
          falloVisto.id = v.fallo.id;
          // La X de turno ya la anima el contador de X de la ronda (xReciente).
          const f = v.fallo;
          if (f.tipo !== 'Turno') mostrar('fallo', () => this.falloVisible.set(f), () => this.falloVisible.set(null), X_MS);
        }
        if (ahora.fase === 'FinRonda' && antes?.fase !== 'FinRonda') {
          this.marcadorAlCerrar.set({ A: (antes ?? ahora).a.puntos, B: (antes ?? ahora).b.puntos });
        }
        previa = v;
      });
    });
  }

  ngOnInit(): void {
    this.seguidor.iniciar('Tablero', this.ruta.snapshot.queryParamMap.get('partida'));
  }
}
