import { computed, inject, Injectable, signal } from '@angular/core';
import { ConexionJuego } from '../../core/conexion-juego';
import { Equipo, PayloadsComando, TipoComando, VistaStaff } from '../../core/contratos';

/** Lo que necesitan las piezas del staff: qué se puede tocar, qué está esperando y cómo mandar. */
@Injectable()
export class AccionesStaff {
  private readonly conexion = inject(ConexionJuego);

  readonly vista = computed(() => this.conexion.vista<'Staff'>() as VistaStaff | null);
  readonly comun = computed(() => this.vista()?.comun ?? null);
  /** R-GEN-04: lo dice la vista, la pantalla no lleva su propio estado. */
  readonly modoManual = computed(() => this.comun()?.modoManual ?? false);
  /** D-41: el sonido del tablero que ve el staff; null si el servidor no lo manda. */
  readonly audio = computed(() => this.vista()?.audio ?? null);
  /** D-51: si el tablero está conectado y con el sonido activado en la PC; null si el servidor no lo manda. */
  readonly tablero = computed(() => this.vista()?.tablero ?? null);
  readonly bloqueado = this.conexion.bloqueado;
  /** R-SAL-16: hasta cuándo (hora del servidor) este celular tiene «No molestar»; null si no. */
  readonly noMolestarHastaMs = this.conexion.noMolestarHastaMs;
  readonly pendiente = this.conexion.pendiente;
  /** Hoja de "Más acciones" (P-STF-20). */
  readonly masAbierto = signal(false);
  /** A4: la vista de códigos para invitar, abierta desde arriba o desde "Más acciones". */
  readonly invitando = signal(false);

  /** El staff solo muestra los botones de `comandosPermitidos`. La pantalla no decide reglas. */
  puede(tipo: TipoComando): boolean {
    // En modo manual no hay reloj: "dar más tiempo" no tiene sentido aunque llegara permitido.
    if (tipo === 'DarMasTiempo' && this.modoManual()) return false;
    return this.vista()?.comandosPermitidos.includes(tipo) ?? false;
  }

  /** R-SAL-16: activa o apaga «No molestar 10 min». */
  alternarNoMolestar() {
    return this.conexion.noMolestar(this.noMolestarHastaMs() === null);
  }

  alternarManual() {
    return this.enviar('CambiarModoManual', { activo: !this.modoManual() });
  }

  /** Cambia una parte del sonido del tablero y conserva el resto (D-41). */
  ajustarAudio(cambio: Partial<{ volumen: number; silenciado: boolean; musica: boolean; efectos: boolean; volumenMusica: number }>) {
    const actual = this.audio();
    if (!actual) return null;
    // Un servidor viejo no manda volumenMusica: se toma el de base (100).
    return this.enviar('AjustarAudio', { ...actual, volumenMusica: actual.volumenMusica ?? 100, ...cambio });
  }

  esperando(tipo: TipoComando): boolean {
    return this.pendiente()?.tipo === tipo;
  }

  /** Deshabilitado: no permitido, sin conexión, esperando vista nueva o con otro comando en vuelo. */
  deshabilitado(tipo: TipoComando): boolean {
    return !this.puede(tipo) || this.bloqueado() || (!!this.pendiente() && !this.esperando(tipo));
  }

  enviar<T extends TipoComando>(tipo: T, payload: PayloadsComando[T]) {
    return this.conexion.enviar(tipo, payload);
  }

  nombre(e: Equipo): string {
    const c = this.comun();
    return c ? (e === 'A' ? c.a : c.b).nombre : '';
  }

  equipo(e: Equipo) {
    const c = this.comun()!;
    return e === 'A' ? c.a : c.b;
  }
}
