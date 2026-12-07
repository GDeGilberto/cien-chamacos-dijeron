import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { VistaTablero } from '../contratos';
import { RelojServidor } from '../reloj-servidor';
import { Cue, detectarCues, segundoDeTic } from './cues';
import { Sintetizador } from './sintetizador';

const CLAVE = 'ccd.sonido';

interface Preferencias {
  volumen: number;
  silenciado: boolean;
  musica: boolean;
}

function leer(): Preferencias {
  try {
    const p = JSON.parse(localStorage.getItem(CLAVE) ?? '{}') as Partial<Preferencias>;
    return {
      volumen: typeof p.volumen === 'number' ? Math.min(1, Math.max(0, p.volumen)) : 0.7,
      silenciado: p.silenciado === true,
      musica: p.musica !== false,
    };
  } catch {
    return { volumen: 0.7, silenciado: false, musica: true };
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
  readonly listo = signal(false);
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
      };
      untracked(() => {
        this.motor.ajustar(prefs.volumen, prefs.silenciado);
        try {
          localStorage.setItem(CLAVE, JSON.stringify(prefs));
        } catch {
          /* sin almacenamiento: se queda en memoria */
        }
        if (!this.listo()) return;
        if (prefs.musica) this.motor.iniciarMusica();
        else this.motor.detenerMusica();
      });
    });
  }

  async activar() {
    const ok = await this.motor.activar();
    this.listo.set(ok);
    if (ok) {
      this.motor.ajustar(this.volumen(), this.silenciado());
      if (this.musica()) this.motor.iniciarMusica();
      this.motor.reproducir('inicioRonda');
    }
  }

  alternarSilencio() {
    this.silenciado.update((s) => !s);
  }

  alternarMusica() {
    this.musica.update((m) => !m);
  }

  ajustarVolumen(v: number) {
    this.volumen.set(Math.min(1, Math.max(0, v)));
    if (v > 0) this.silenciado.set(false);
  }

  /** El tablero llama esto con cada vista nueva. */
  alVer(vista: VistaTablero | null) {
    const cues: Cue[] = detectarCues(this.vistaPrevia, vista);
    this.vistaPrevia = vista;
    cues.forEach((c) => this.motor.reproducir(c));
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
