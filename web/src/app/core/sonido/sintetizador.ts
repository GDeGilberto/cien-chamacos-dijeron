import { Cue } from './cues';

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

  ajustar(volumen: number, silenciado: boolean) {
    this.volumen = volumen;
    this.silenciado = silenciado;
    this.aplicarVolumen();
  }

  private aplicarVolumen() {
    if (!this.ctx) return;
    const base = this.silenciado ? 0 : this.volumen;
    const t = this.ctx.currentTime;
    this.efectos.gain.setTargetAtTime(base, t, 0.02);
    // La música siempre queda por debajo de los efectos.
    this.musica.gain.setTargetAtTime(base * 0.3, t, 0.05);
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

  reproducir(cue: Cue) {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const t = c.currentTime + 0.01;
    const e = this.efectos;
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
      case 'inicioRonda':
        [N.G4, N.C5, N.E5].forEach((f, i) => this.tono(e, f, t + i * 0.12, 0.35, 'triangle', 0.3));
        break;
    }
  }

  /** Música de fondo: bajo + campanitas en un lazo de 4 compases (C – Am – F – G), original, sin archivos. */
  iniciarMusica() {
    if (!this.ctx || this.temporizadorMusica) return;
    this.proximoCompas = this.ctx.currentTime + 0.1;
    this.compas = 0;
    const programar = () => {
      const c = this.ctx!;
      while (this.proximoCompas < c.currentTime + 0.6) {
        this.compasMusical(this.proximoCompas, this.compas % 4);
        this.proximoCompas += 2; // 120 bpm: un compás de 4 tiempos = 2 s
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

  private compasMusical(t: number, i: number) {
    const m = this.musica;
    const bajo = [N.C3, N.A3 / 2, N.F3, N.G3][i];
    const arpegio = [
      [N.C5, N.E5, N.G5, N.E5],
      [N.C5, N.E5, N.A5, N.E5],
      [N.C5, N.F4 * 2, N.A5, N.F4 * 2],
      [N.D5, N.G4 * 2, N.B4 * 2, N.G4 * 2],
    ][i];
    [0, 1].forEach((k) => this.tono(m, bajo, t + k, 0.9, 'triangle', 0.5));
    arpegio.forEach((f, k) => this.tono(m, f, t + k * 0.5, 0.45, 'sine', 0.35));
    // Remate alegre en el último tiempo de cada vuelta.
    if (i === 3) this.tono(m, N.G5, t + 1.5, 0.4, 'triangle', 0.3);
  }

  cerrar() {
    this.detenerMusica();
    void this.ctx?.close();
    this.ctx = null;
  }
}
