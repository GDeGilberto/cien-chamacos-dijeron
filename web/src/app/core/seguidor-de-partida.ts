import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { API_JUEGO } from './api-juego';
import { ConexionJuego } from './conexion-juego';
import { RolPantalla } from './contratos';

const CADA_MS = 3000;

/**
 * Pregunta cada 3 s cuál es la partida actual (`GET /api/partida/actual`) y une la conexión a ella.
 * Si el staff crea otra partida, la pantalla se cambia sola.
 */
@Injectable()
export class SeguidorDePartida {
  private readonly api = inject(API_JUEGO);
  private readonly conexion = inject(ConexionJuego);
  private temporizador: ReturnType<typeof setTimeout> | null = null;
  private rol: RolPantalla = 'Tablero';
  private fija: string | null = null;
  private destruido = false;
  private turno = 0;

  /** null = todavía no sabemos; '' = no hay partida. */
  readonly partidaId = signal<string | null>(null);

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
      this.detener();
    });
  }

  /** `fija`: id que manda la URL (`?partida=`) o que acaba de crear el staff. */
  iniciar(rol: RolPantalla, fija: string | null = null) {
    this.rol = rol;
    this.fija = fija;
    void this.revisar();
  }

  /** El staff acaba de crear una partida: úsala ya, sin esperar al siguiente sondeo. */
  usar(partidaId: string) {
    this.fija = partidaId;
    this.partidaId.set(partidaId);
    void this.conexion.iniciar(this.rol, partidaId);
    void this.revisar();
  }

  private async revisar() {
    this.detener();
    if (this.destruido) return;
    // Cada revisión invalida a las anteriores que sigan esperando la red: nunca hay dos cadenas.
    const turno = ++this.turno;
    const conocida = this.partidaId() || null;
    let id: string | null = this.fija ?? conocida;
    try {
      const actual = await this.api.partidaActual();
      // Si no hay partida activa (por ejemplo, la actual ya terminó) se queda en la que se ve.
      id = actual ?? conocida ?? this.fija;
    } catch {
      // Falla de red: se conserva la partida que ya se seguía (no se "pierde" la pantalla).
    }
    if (this.destruido || turno !== this.turno) return;
    if (id && id !== this.partidaId()) {
      this.partidaId.set(id);
      void this.conexion.iniciar(this.rol, id);
    } else if (!id) {
      this.partidaId.set('');
    }
    this.temporizador = setTimeout(() => void this.revisar(), CADA_MS);
  }

  private detener() {
    if (this.temporizador) clearTimeout(this.temporizador);
    this.temporizador = null;
  }
}
