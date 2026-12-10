import { Cue } from './cues';
import { esCueEmocion, planEmocion, Soplo, Voz } from './emocion';

type Onda = OscillatorType;

/** Notas en Hz (afinación estándar): suficientes para los efectos y la melodía propia. */
const N = {
  C3: 130.81,
  G3: 196,
  A3: 220,
  F3: 174.61,
  C4: 261.63,
  D4: 293.66,
  E4: 329.63,
  F4: 349.23,
  G4: 392,
  A4: 440,
  B4: 493.88,
  C5: 523.25,
  D5: 587.33,
  E5: 659.25,
  G5: 783.99,
  A5: 880,
  C6: 1046.5,
  E6: 1318.5,
};

/**
 * Todo el audio del juego se genera aquí con Web Audio: no hay archivos, ni licencias, ni peso extra (ADR 0017:
 * nada del programa original). Los efectos y la música salen de osciladores.
 */
export class Sintetizador {
  private ctx: AudioContext | null = null;
  private efectos!: GainNode;
  private musica!: GainNode;
  private temporizadorMusica: ReturnType<typeof setInterval> | null = null;
  private proximoCompas = 0;
  private compas = 0;
  private volumen = 0.7;
  private silenciado = false;
  /** Efectos (aciertos, X, aplausos) aparte de la música: se pueden apagar solos. */
  private efectosActivos = true;
  private musicaBaja = false;

  /** Debe llamarse dentro de un gesto del usuario (política de autoplay). Devuelve si quedó listo. */
  async activar(): Promise<boolean> {
    if (typeof AudioContext === 'undefined') return false;
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.efectos = this.ctx.createGain();
      this.musica = this.ctx.createGain();
      this.efectos.connect(this.ctx.destination);
      this.musica.connect(this.ctx.destination);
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
    // La música siempre queda por debajo de los efectos.
    this.musica.gain.setTargetAtTime(base * (this.musicaBaja ? 0.12 : 0.3), t, 0.15);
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

  private bombo(destino: GainNode, t: number) {
    this.tono(destino, 150, t, 0.18, 'sine', 0.9, 45);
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

  /** Música de fondo estilo concurso de TV: bombo, palmada, platillo, bajo corrido y metales cortos (C – F – G – C). */
  iniciarMusica() {
    if (!this.ctx || this.temporizadorMusica) return;
    this.proximoCompas = this.ctx.currentTime + 0.1;
    this.compas = 0;
    const programar = () => {
      const c = this.ctx!;
      while (this.proximoCompas < c.currentTime + 0.6) {
        this.compasMusical(this.proximoCompas, this.compas % 4);
        this.proximoCompas += 2; // 120 bpm: 4 tiempos en 2 s; 16 pasos de 0,125 s
        this.compas++;
      }
    };
    programar();
    this.temporizadorMusica = setInterval(programar, 200);
  }

  detenerMusica() {
    if (this.temporizadorMusica) clearInterval(this.temporizadorMusica);
    this.temporizadorMusica = null;
  }

  /** Durante las rondas la música baja para no tapar al presentador. */
  bajarMusica(baja: boolean) {
    this.musicaBaja = baja;
    this.aplicarVolumen();
  }

  private compasMusical(t: number, i: number) {
    const m = this.musica;
    const paso = 0.125;
    const raiz = [N.C3, N.F3, N.G3, N.C3][i];
    const acorde = [
      [N.C5, N.E5, N.G5],
      [N.C5, N.F4 * 2, N.A5],
      [N.D5, N.G4 * 2, N.B4 * 2],
      [N.C5, N.E5, N.G5],
    ][i];
    for (let k = 0; k < 16; k++) {
      const tk = t + k * paso;
      if (k % 4 === 0) this.bombo(m, tk);
      if (k === 4 || k === 12) this.soplo(m, tk, 0.12, 0.35, 'bandpass', 1800); // palmada
      if (k % 4 === 2) this.soplo(m, tk, 0.05, 0.18, 'highpass', 7000); // platillo cerrado
      // Bajo corrido en corcheas: raíz, raíz, octava, raíz.
      if (k % 2 === 0)
        this.tono(m, [raiz, raiz, raiz * 2, raiz][(k / 2) % 4], tk, 0.11, 'sawtooth', 0.28);
    }
    // Metales cortos sincopados (pasos 3, 6, 10, 14).
    [3, 6, 10, 14].forEach((k) =>
      acorde.forEach((f) => this.tono(m, f, t + k * paso, 0.1, 'square', 0.1)),
    );
    // Remate al final de la vuelta.
    if (i === 3)
      [N.C5, N.E5, N.G5, N.C6].forEach((f, k) =>
        this.tono(m, f, t + 1.5 + k * paso, 0.12, 'triangle', 0.25),
      );
  }

  cerrar() {
    this.detenerMusica();
    void this.ctx?.close();
    this.ctx = null;
  }
}
