import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { AudioVista, VistaTablero } from '../contratos';
import { RelojServidor } from '../reloj-servidor';
import { Cue, detectarCues, segundoDeTic } from './cues';
import { CUE_POR_ESTADO, EstadoAvatar, tonoDeAvatar } from './emocion';
import { Sintetizador } from './sintetizador';

export type { EstadoAvatar } from './emocion';
export { CUE_POR_ESTADO } from './emocion';

const CLAVE = 'ccd.sonido';

interface Preferencias {
  volumen: number;
  silenciado: boolean;
  musica: boolean;
  efectos: boolean;
}

function leer(): Preferencias {
  try {
    const p = JSON.parse(localStorage.getItem(CLAVE) ?? '{}') as Partial<Preferencias>;
    return {
      volumen: typeof p.volumen === 'number' ? Math.min(1, Math.max(0, p.volumen)) : 0.7,
      silenciado: p.silenciado === true,
      musica: p.musica !== false,
      efectos: p.efectos !== false,
    };
  } catch {
    return { volumen: 0.7, silenciado: false, musica: true, efectos: true };
  }
}

/**
 * Sonido del tablero (solo el proyector suena). Escucha la vista, la traduce a cues con `detectarCues` y los toca.
 * El navegador no deja sonar sin un clic: hasta `activar()` queda `listo = false` y el tablero muestra "Activar sonido".
 */
@Injectable({ providedIn: 'root' })
export class ServicioSonido {
  private readonly motor = new Sintetizador();
  private readonly inicial = leer();
  readonly volumen = signal(this.inicial.volumen);
  readonly silenciado = signal(this.inicial.silenciado);
  readonly musica = signal(this.inicial.musica);
  readonly efectos = signal(this.inicial.efectos);
  readonly listo = signal(false);
  /** Sube con cada efecto grande (todo menos el tic y el botón): la música de la partida baja un rato. */
  readonly efectoGrande = signal(0);
  /** Lo que se ve en el control: apagado si está en silencio o con volumen 0. */
  readonly suena = computed(() => this.listo() && !this.silenciado() && this.volumen() > 0);

  private vistaPrevia: VistaTablero | null = null;
  private ultimoTic: number | null = null;
  private vence: number | null = null;
  private readonly reloj = inject(RelojServidor);

  constructor() {
    const ritmo = setInterval(
      () => this.tic(this.vence === null ? null : this.vence - this.reloj.ahora()),
      200,
    );
    inject(DestroyRef).onDestroy(() => {
      clearInterval(ritmo);
      this.motor.cerrar();
    });
    effect(() => {
      const prefs: Preferencias = {
        volumen: this.volumen(),
        silenciado: this.silenciado(),
        musica: this.musica(),
        efectos: this.efectos(),
      };
      untracked(() => {
        this.motor.ajustar(prefs.volumen, prefs.silenciado, prefs.efectos);
        try {
          localStorage.setItem(CLAVE, JSON.stringify(prefs));
        } catch {
          /* sin almacenamiento: se queda en memoria */
        }
        // La música de fondo ahora es la canción de la partida (MusicaTablero); el sintetizador ya no la toca.
        this.motor.detenerMusica();
      });
    });
  }

  async activar() {
    const ok = await this.motor.activar();
    this.listo.set(ok);
    if (ok) {
      this.motor.ajustar(this.volumen(), this.silenciado(), this.efectos());
      this.sonar('inicioRonda');
    }
  }

  alternarSilencio() {
    this.silenciado.update((s) => !s);
  }

  alternarMusica() {
    this.musica.update((m) => !m);
  }

  alternarEfectos() {
    this.efectos.update((e) => !e);
  }

  ajustarVolumen(v: number) {
    this.volumen.set(Math.min(1, Math.max(0, v)));
    if (v > 0) this.silenciado.set(false);
  }

  /** Último ajuste del staff ya aplicado, para no pisar lo que se mueva a mano en el tablero con la misma vista. */
  private audioDelStaff: AudioVista | null = null;

  /** D-41: lo que fijó el staff desde su celular manda sobre las preferencias locales, una sola vez por cambio. */
  private aplicarDelStaff(audio: AudioVista | null | undefined) {
    if (!audio) return;
    const previo = this.audioDelStaff;
    if (previo && previo.volumen === audio.volumen && previo.silenciado === audio.silenciado && previo.musica === audio.musica && (previo.efectos ?? true) === (audio.efectos ?? true)) return;
    this.audioDelStaff = audio;
    this.volumen.set(Math.min(1, Math.max(0, audio.volumen / 100)));
    this.silenciado.set(audio.silenciado);
    this.musica.set(audio.musica);
    this.efectos.set(audio.efectos ?? true);
  }

  /**
   * El tablero llama esto con cada vista nueva. `completa`: es la vista de `Unirse` (tras reconectar); no se compara con
   * la anterior, así lo ocurrido en la caída no suena de golpe.
   */
  alVer(vista: VistaTablero | null, completa = false) {
    if (completa) this.vistaPrevia = null;
    this.aplicarDelStaff(vista?.audio);
    const cues: Cue[] = detectarCues(this.vistaPrevia, vista);
    this.vistaPrevia = vista;
    cues.forEach((c) => this.sonar(c));
    // La música sube en espera/presentación/final y baja mientras se juega una ronda.
    const enRonda =
      !!vista &&
      ['CaraACara', 'Desempate', 'Control', 'Robo', 'FinRonda'].includes(vista.comun.fase) &&
      (vista.comun.ronda?.numero ?? 0) > 0;
    this.motor.bajarMusica(enRonda);
    const c = vista?.comun;
    // El reloj solo cuenta si corre: en pausa o modo manual no hay tic-tac.
    this.vence = c && c.reloj && !c.pausa && !c.modoManual ? c.reloj.venceEpochMs : null;
  }

  /**
   * Sonido de emoción del avatar (no habla: hace un sonido corto). 'espera' no suena. Respeta silencio y efectos apagados
   * (el motor sube/baja la ganancia de efectos; aquí ni se programa el sonido si no se va a oír).
   */
  emocion(estado: EstadoAvatar, avatar?: string) {
    const cue = CUE_POR_ESTADO[estado];
    if (!cue || !this.listo() || this.silenciado() || !this.efectos() || this.volumen() <= 0) return;
    this.sonar(cue, tonoDeAvatar(avatar));
  }

  private sonar(cue: Cue, tono?: number) {
    this.motor.reproducir(cue, tono);
    if (cue !== 'tic' && cue !== 'boton') this.efectoGrande.update((n) => n + 1);
  }

  /** Un tic por segundo en los últimos 3 s. Público para probarlo sin esperar. */
  tic(restanteMs: number | null) {
    const s = segundoDeTic(restanteMs);
    if (s === null) {
      this.ultimoTic = null;
      return;
    }
    if (s === this.ultimoTic) return;
    this.ultimoTic = s;
    this.motor.reproducir('tic');
  }
}
