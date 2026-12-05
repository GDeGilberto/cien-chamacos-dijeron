import { computed, inject, Injectable, OnDestroy, signal } from '@angular/core';
import {
  AvisoServidor,
  PayloadsComando,
  ResultadoComando,
  RolPantalla,
  SobreComando,
  SobreVista,
  TipoComando,
  VistasPorRol,
} from './contratos';
import { EstadoTransporte, FUENTE_DE_VISTAS } from './fuente-de-vistas';
import { TEXTOS, textoRechazo } from './textos';
import { nuevoCommandId } from './uuid';

export interface AvisoPantalla {
  tipo: 'Deshacer' | 'Rechazado' | 'Error';
  titulo: string;
  detalle: string | null;
}

export const DURACION_AVISO_MS = 3000;
const MAX_INTENTOS = 30;
const REINTENTO_UNIRSE_MS = 2000;

/**
 * Conexión de una pantalla con la partida: recibe vistas, manda comandos.
 * - Descarta vistas con `seq` menor o igual al último.
 * - Al reconectar vuelve a `Unirse` y bloquea los botones hasta recibir la vista nueva.
 * - Reintenta un comando con el mismo `commandId` si la red falla (el servidor es idempotente).
 * - Sin UI optimista: `pendiente` dice qué comando espera respuesta.
 * Se provee por pantalla (`providers: [ConexionJuego]`).
 */
@Injectable()
export class ConexionJuego implements OnDestroy {
  private readonly fuente = inject(FUENTE_DE_VISTAS);

  private rol: RolPantalla | null = null;
  private partidaId: string | null = null;
  private conectada = false;
  private ultimoSeq = -1;
  private ultimaEpoca: string | null = null;
  private esperas: (() => void)[] = [];
  private temporizadorAviso: ReturnType<typeof setTimeout> | null = null;

  readonly transporte = signal<EstadoTransporte>('desconectado');
  /** Tras reconectar, hasta que `Unirse` devuelva la vista completa. */
  readonly esperandoVistaNueva = signal(false);
  readonly sobre = signal<SobreVista | null>(null);
  readonly pendiente = signal<{ tipo: TipoComando; commandId: string } | null>(null);
  readonly aviso = signal<AvisoPantalla | null>(null);

  readonly seq = computed(() => this.sobre()?.seq ?? null);
  readonly reconectando = computed(
    () => this.transporte() === 'reconectando' || (this.transporte() === 'conectado' && this.esperandoVistaNueva()),
  );
  /** Los botones se bloquean sin conexión, esperando la vista nueva o con un comando en vuelo. */
  readonly bloqueado = computed(() => this.transporte() !== 'conectado' || this.esperandoVistaNueva());

  vista<R extends RolPantalla>(): VistasPorRol[R] | null {
    return (this.sobre()?.payload as VistasPorRol[R] | undefined) ?? null;
  }

  async iniciar(rol: RolPantalla, partidaId: string): Promise<void> {
    this.rol = rol;
    if (this.partidaId !== partidaId) {
      this.partidaId = partidaId;
      this.ultimoSeq = -1;
      this.ultimaEpoca = null;
      this.sobre.set(null);
    }
    if (!this.conectada) {
      this.conectada = true;
      await this.fuente.conectar({
        vista: (s) => this.recibir(s),
        aviso: (a) => this.recibirAviso(a),
        estado: (e) => this.cambioDeTransporte(e),
      });
    }
    await this.unirse();
  }

  /**
   * Acepta una vista si es del rol y más nueva que la última. Devuelve si la aceptó.
   * Otra `epoca` = el servidor reinició: el `seq` vuelve a contar y la vista se acepta.
   * `completa` (la respuesta de `Unirse`) siempre reemplaza la vista actual.
   */
  recibir(sobre: SobreVista, completa = false): boolean {
    if (sobre.tipo !== this.rol) return false;
    if (this.partidaId && sobre.payload.comun.partidaId !== this.partidaId) return false;
    const mismaEpoca = sobre.epoca === this.ultimaEpoca;
    if (!completa && mismaEpoca && sobre.seq <= this.ultimoSeq) return false;
    this.ultimaEpoca = sobre.epoca;
    this.ultimoSeq = sobre.seq;
    this.sobre.set(sobre);
    return true;
  }

  async enviar<T extends TipoComando>(tipo: T, payload: PayloadsComando[T]): Promise<ResultadoComando | null> {
    if (this.pendiente() || this.bloqueado()) return null;
    const comun = this.sobre()?.payload.comun;
    const sobre: SobreComando<T> = {
      tipo,
      commandId: nuevoCommandId(),
      turnoId: comun ? comun.turnoId : null,
      payload,
    };
    this.pendiente.set({ tipo, commandId: sobre.commandId });
    try {
      const resultado = await this.enviarConReintento(sobre as SobreComando);
      if (!resultado.aceptado && resultado.rechazo) {
        const t = textoRechazo(resultado.rechazo.codigo);
        this.mostrarAviso({ tipo: 'Rechazado', titulo: t.titulo, detalle: t.detalle });
      }
      return resultado;
    } catch {
      this.mostrarAviso({ tipo: 'Error', titulo: TEXTOS.errorRed.titulo, detalle: TEXTOS.errorRed.detalle });
      return null;
    } finally {
      this.pendiente.set(null);
    }
  }

  cerrarAviso() {
    this.aviso.set(null);
  }

  ngOnDestroy(): void {
    this.liberarEsperas();
    if (this.temporizadorAviso) clearTimeout(this.temporizadorAviso);
    void this.fuente.desconectar();
  }

  // ---------- internos ----------

  private async enviarConReintento(sobre: SobreComando): Promise<ResultadoComando> {
    let ultimoError: unknown;
    for (let intento = 0; intento < MAX_INTENTOS; intento++) {
      try {
        return await this.fuente.enviar(sobre);
      } catch (e) {
        ultimoError = e;
        await this.esperarConexion();
      }
    }
    throw ultimoError;
  }

  /** Resuelve cuando hay transporte conectado (no exige la vista nueva: el reintento es del mismo comando). */
  private esperarConexion(): Promise<void> {
    if (this.transporte() === 'conectado') return Promise.resolve();
    return new Promise((r) => this.esperas.push(r));
  }

  private liberarEsperas() {
    const esperas = this.esperas;
    this.esperas = [];
    esperas.forEach((r) => r());
  }

  private cambioDeTransporte(estado: EstadoTransporte) {
    const previo = this.transporte();
    this.transporte.set(estado);
    if (estado === 'reconectando') this.esperandoVistaNueva.set(true);
    if (estado === 'conectado') {
      this.liberarEsperas();
      if (previo === 'reconectando' && this.partidaId) void this.unirse();
    }
  }

  private async unirse() {
    if (!this.partidaId || !this.rol) return;
    this.esperandoVistaNueva.set(true);
    try {
      const sobre = await this.fuente.unirse(this.partidaId, this.rol);
      // La vista de Unirse es la completa: siempre reemplaza a la actual.
      this.recibir(sobre, true);
      this.esperandoVistaNueva.set(false);
    } catch {
      // Sigue bloqueado y vuelve a intentar en un momento.
      setTimeout(() => void this.unirse(), REINTENTO_UNIRSE_MS);
    }
  }

  private recibirAviso(aviso: AvisoServidor) {
    // El tablero no puede nombrar una respuesta que vuelve a estar oculta (ADR 0009, R-DSH-04).
    const titulo = this.rol === 'Tablero' && aviso.tipo === 'Deshacer' ? TEXTOS.tablero.seDeshizo : aviso.texto;
    this.mostrarAviso({
      tipo: aviso.tipo,
      titulo,
      detalle: aviso.tipo === 'Deshacer' ? 'Las tres pantallas muestran este aviso 3 s. No hay rehacer.' : null,
    });
  }

  private mostrarAviso(aviso: AvisoPantalla) {
    this.aviso.set(aviso);
    if (this.temporizadorAviso) clearTimeout(this.temporizadorAviso);
    this.temporizadorAviso = setTimeout(() => this.aviso.set(null), DURACION_AVISO_MS);
  }
}
