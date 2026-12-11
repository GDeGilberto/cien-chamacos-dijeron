import { Cue } from './cues';
import { esCueEmocion, planEmocion, Soplo, Voz } from './emocion';

type Onda = OscillatorType;

/** Notas en Hz (afinación estándar): los que usan los efectos. */
const N = {
  C4: 261.63,
  D4: 293.66,
  E4: 329.63,
  F4: 349.23,
  G4: 392,
  A4: 440,
  B4: 493.88,
  C5: 523.25,
  E5: 659.25,
  G5: 783.99,
  A5: 880,
  C6: 1046.5,
  E6: 1318.5,
};

/**
 * Todo el audio del juego se genera aquí con Web Audio: no hay archivos, ni licencias, ni peso extra (ADR 0017:
 * nada del programa original). Los efectos salen de osciladores y ruido filtrado. La música de la partida es una canción real (`core/musica-tablero.ts`).
 */
export class Sintetizador {
  private ctx: AudioContext | null = null;
  private efectos!: GainNode;
  private volumen = 0.7;
  private silenciado = false;
  /** Efectos (aciertos, X, aplausos): se pueden apagar solos. */
  private efectosActivos = true;

  /** El navegador puede suspender el audio (pestaña en segundo plano, bloqueo): avisa si volvió a sonar o quedó mudo (D-51). */
  alCambiarEstado: ((corriendo: boolean) => void) | null = null;

  corriendo(): boolean {
    return this.ctx?.state === 'running';
  }

  /** Intenta reanudar sin gesto del usuario (a veces el navegador lo permite); el resultado llega por `alCambiarEstado`. */
  reanudar(): void {
    if (this.ctx && this.ctx.state !== 'running') void this.ctx.resume().catch(() => undefined);
  }

  /** Debe llamarse dentro de un gesto del usuario (política de autoplay). Devuelve si quedó listo. */
  async activar(): Promise<boolean> {
    if (typeof AudioContext === 'undefined') return false;
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.efectos = this.ctx.createGain();
      this.efectos.connect(this.ctx.destination);
      const ctx = this.ctx;
      ctx.onstatechange = () => this.alCambiarEstado?.(ctx.state === 'running');
      this.aplicarVolumen();
    }
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    return this.ctx.state === 'running';
  }

  ajustar(volumen: number, silenciado: boolean, efectos = true) {
    this.volumen = volumen;
    this.silenciado = silenciado;
    this.efectosActivos = efectos;
    this.aplicarVolumen();
  }

  private aplicarVolumen() {
    if (!this.ctx) return;
    const base = this.silenciado ? 0 : this.volumen;
    const t = this.ctx.currentTime;
    this.efectos.gain.setTargetAtTime(this.efectosActivos ? base : 0, t, 0.02);
  }

  private tono(
    destino: GainNode,
    f: number,
    inicio: number,
    dur: number,
    onda: Onda = 'sine',
    pico = 0.4,
    fFinal?: number,
  ) {
    const c = this.ctx!;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = onda;
    osc.frequency.setValueAtTime(f, inicio);
    if (fFinal) osc.frequency.exponentialRampToValueAtTime(fFinal, inicio + dur);
    g.gain.setValueAtTime(0.0001, inicio);
    g.gain.exponentialRampToValueAtTime(pico, inicio + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, inicio + dur);
    osc.connect(g).connect(destino);
    osc.start(inicio);
    osc.stop(inicio + dur + 0.05);
  }

  reproducir(cue: Cue, tono = 1) {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const t = c.currentTime + 0.01;
    const e = this.efectos;
    if (esCueEmocion(cue)) {
      const plan = planEmocion(cue, tono);
      plan.voces.forEach((v) => this.voz(e, t, v));
      plan.soplos.forEach((s) => this.respiro(e, t, s));
      return;
    }
    switch (cue) {
      case 'acierto': // ding de dos notas
        this.tono(e, N.E6, t, 0.5, 'sine', 0.45);
        this.tono(e, N.A5, t, 0.5, 'triangle', 0.2);
        this.tono(e, N.C6, t + 0.12, 0.6, 'sine', 0.4);
        break;
      case 'x': // buzzer grave
        this.tono(e, 150, t, 0.7, 'sawtooth', 0.45, 110);
        this.tono(e, 155, t, 0.7, 'square', 0.18, 112);
        break;
      case 'boton': // campanita
        [1, 2.76, 5.4].forEach((m, i) =>
          this.tono(e, N.A5 * m * 0.5, t, 0.9 - i * 0.2, 'sine', 0.35 / (i + 1)),
        );
        break;
      case 'robo': // sirena corta
        for (let i = 0; i < 3; i++) {
          this.tono(e, 600, t + i * 0.45, 0.22, 'sawtooth', 0.22, 900);
          this.tono(e, 900, t + i * 0.45 + 0.22, 0.22, 'sawtooth', 0.22, 600);
        }
        break;
      case 'tic':
        this.tono(e, 1100, t, 0.07, 'square', 0.18);
        break;
      case 'cobro': // monedas que suben
        [N.C5, N.E5, N.G5, N.C6, N.E6].forEach((f, i) =>
          this.tono(e, f, t + i * 0.09, 0.3, 'triangle', 0.3),
        );
        break;
      case 'fanfarria':
        [
          [N.C4, N.E4, N.G4],
          [N.C4, N.F4, N.A4],
          [N.D4, N.G4, N.B4],
          [N.C5, N.E5, N.G5],
        ].forEach((acorde, i) =>
          acorde.forEach((f) => this.tono(e, f, t + i * 0.28, i === 3 ? 1.4 : 0.3, 'square', 0.14)),
        );
        break;
      case 'aplausos':
        this.aplausos(t);
        break;
      case 'pausa': // dos notas descendentes
        [N.E5, N.C5].forEach((f, k) => this.tono(e, f, t + k * 0.2, 0.4, 'triangle', 0.3));
        break;
      case 'inicioRonda':
        [N.G4, N.C5, N.E5].forEach((f, i) => this.tono(e, f, t + i * 0.12, 0.35, 'triangle', 0.3));
        break;
    }
  }

  /** Nota de «voz»: sierra -> formantes paso-banda en paralelo -> envolvente con rampas (sin clics). */
  private voz(destino: GainNode, t0: number, v: Voz) {
    const c = this.ctx!;
    const ini = t0 + v.ini;
    const fin = ini + v.dur;
    const osc = c.createOscillator();
    osc.type = v.onda;
    osc.frequency.setValueAtTime(v.f0, ini);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, v.f1), fin);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, ini);
    g.gain.exponentialRampToValueAtTime(v.pico * 0.4, ini + v.ataque);
    g.gain.setValueAtTime(v.pico * 0.4, Math.max(ini + v.ataque, fin - v.dur * 0.35));
    g.gain.exponentialRampToValueAtTime(0.0001, fin);
    g.connect(destino);
    for (const [f, q, ganancia] of v.formantes) {
      const b = c.createBiquadFilter();
      b.type = 'bandpass';
      b.frequency.value = f;
      b.Q.value = q;
      const gf = c.createGain();
      gf.gain.value = ganancia * 2.5; // el paso-banda quita mucha energía a la sierra
      osc.connect(b).connect(gf).connect(g);
    }
    if (v.vibHz && v.vibProf) {
      const lfo = c.createOscillator();
      const prof = c.createGain();
      lfo.frequency.value = v.vibHz;
      prof.gain.value = v.f0 * v.vibProf;
      lfo.connect(prof).connect(osc.frequency);
      lfo.start(ini);
      lfo.stop(fin + 0.05);
    }
    osc.start(ini);
    osc.stop(fin + 0.05);
  }

  /** Ráfaga de ruido con filtro que se desplaza (palmas suaves, respiración). */
  private respiro(destino: GainNode, t0: number, s: Soplo) {
    const c = this.ctx!;
    const ini = t0 + s.ini;
    const fin = ini + s.dur;
    const src = c.createBufferSource();
    src.buffer = this.bufferRuido();
    const f = c.createBiquadFilter();
    f.type = s.filtro;
    f.Q.value = s.q;
    f.frequency.setValueAtTime(s.f0, ini);
    f.frequency.linearRampToValueAtTime(s.f1, fin);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, ini);
    g.gain.exponentialRampToValueAtTime(s.pico, ini + s.ataque);
    g.gain.exponentialRampToValueAtTime(0.0001, fin);
    src.connect(f).connect(g).connect(destino);
    src.start(ini, Math.random() * 0.5);
    src.stop(fin + 0.05);
  }

  private ruido: AudioBuffer | null = null;

  private bufferRuido(): AudioBuffer {
    if (!this.ruido) {
      const c = this.ctx!;
      this.ruido = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const d = this.ruido.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    return this.ruido;
  }

  /** Ráfaga de ruido filtrado: sirve para platillos, palmadas y aplausos. */
  private soplo(
    destino: GainNode,
    inicio: number,
    dur: number,
    pico: number,
    filtro: BiquadFilterType,
    freq: number,
  ) {
    const c = this.ctx!;
    const src = c.createBufferSource();
    src.buffer = this.bufferRuido();
    const f = c.createBiquadFilter();
    f.type = filtro;
    f.frequency.value = freq;
    const g = c.createGain();
    g.gain.setValueAtTime(pico, inicio);
    g.gain.exponentialRampToValueAtTime(0.0001, inicio + dur);
    src.connect(f).connect(g).connect(destino);
    src.start(inicio, Math.random() * 0.5);
    src.stop(inicio + dur + 0.05);
  }

  /** Aplausos: muchas palmadas de ruido en ráfaga de unos 2 s. */
  private aplausos(t: number) {
    for (let i = 0; i < 34; i++) {
      const k = t + Math.random() * 1.9;
      this.soplo(
        this.efectos,
        k,
        0.06,
        0.1 + Math.random() * 0.1,
        'bandpass',
        1400 + Math.random() * 1800,
      );
    }
  }

  cerrar() {
    void this.ctx?.close();
    this.ctx = null;
  }
}
