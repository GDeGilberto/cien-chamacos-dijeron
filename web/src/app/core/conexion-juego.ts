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
import { ErrorDelServidor, EstadoTransporte, FUENTE_DE_VISTAS, MotivoDeDesplazo, ResultadoDeEntrada, SolicitudDeEntrada } from './fuente-de-vistas';
import { RelojServidor } from './reloj-servidor';
import { consumirTomaPendiente } from './toma-pendiente';
import { TEXTOS, textoRechazo } from './textos';
import { nuevoCommandId } from './uuid';

export interface AvisoPantalla {
  tipo: 'Deshacer' | 'Rechazado' | 'Error';
  titulo: string;
  detalle: string | null;
}

/**
 * R-SAL-13: dónde va este celular cuando otro ya es el árbitro (o el presentador) de la sala.
 * `normal`: nada pasa. `esperando`: pidió entrar y corre el plazo. `ocupado`: otro celular ya está esperando antes.
 * R-SAL-16: `noAtiende`: el que está activó «No molestar» (hora del servidor en `hastaMs`); no se le avisó.
 * `rechazado`: el que está dijo que no (puede pedir otra vez cuando pase `hastaMs`). `cerrado`: dos «no» seguidos.
 * `desplazado`: otro celular tomó su lugar. Fuera de `normal` no se vuelve a unir solo: lo decide la persona.
 * R-SAL-14: `organizador`: el dueño de la cuenta lo sacó (solo puede salir; no pide de vuelta). `tomado`: esperaba entrar y
 * el organizador tomó el control antes.
 */
export type EstadoDeEntrada =
  | { fase: 'normal' }
  | { fase: 'esperando'; venceMs: number }
  | { fase: 'ocupado' }
  | { fase: 'rechazado'; hastaMs: number }
  | { fase: 'noAtiende'; hastaMs: number }
  | { fase: 'cerrado' }
  | { fase: 'desplazado' }
  | { fase: 'organizador' }
  | { fase: 'tomado' };

/** R-SAL-14: cómo va «Tomar el control»: `ninguno` (ventana cerrada), `confirmando`, `tomando` (esperando al servidor) o `error`. */
export type TomaDeControl = 'ninguno' | 'confirmando' | 'tomando' | 'error';

/** Cuánto espera quien fue rechazado para pedir otra vez, y cuántos «no» seguidos cierran la puerta. */
export const ESPERA_TRAS_RECHAZO_MS = 60_000;
export const RECHAZOS_PARA_CERRAR = 2;

/** Otro celular quiere el rol de este: hasta cuándo (hora del servidor) y de qué rol. */
export interface SolicitudPendiente {
  rol: 'Staff' | 'Presentador';
  venceMs: number;
}

export const DURACION_AVISO_MS = 3000;
const MAX_INTENTOS = 30;
const REINTENTO_UNIRSE_MS = 2000;

/** Espera entre reintentos de un comando: 300 ms y luego el doble, hasta 2 s. */
export function esperaEntreIntentos(intento: number): number {
  return Math.min(2000, 300 * 2 ** intento);
}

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
  private readonly relojServidor = inject(RelojServidor);
  private destruido = false;
  private temporizadorUnirse: ReturnType<typeof setTimeout> | null = null;

  private rol: RolPantalla | null = null;
  private partidaId: string | null = null;
  private conectada = false;
  private ultimoSeq = -1;
  private ultimaEpoca: string | null = null;
  private esperas: (() => void)[] = [];
  private temporizadorAviso: ReturnType<typeof setTimeout> | null = null;
  private sonidoInformado = false;

  readonly transporte = signal<EstadoTransporte>('desconectado');
  /** Tras reconectar, hasta que `Unirse` devuelva la vista completa. */
  readonly esperandoVistaNueva = signal(false);
  readonly sobre = signal<SobreVista | null>(null);
  /** Sube cada vez que se acepta una vista completa (la de `Unirse`): sin vista anterior fiable, no hay qué comparar. */
  readonly entregasCompletas = signal(0);
  readonly pendiente = signal<{ tipo: TipoComando; commandId: string } | null>(null);
  readonly aviso = signal<AvisoPantalla | null>(null);
  /** `Unirse` respondió NoPermitido: la sesión ya no vale (hay que volver a pedir el PIN). */
  readonly sinPermiso = signal(false);
  /** R-SAL-13: este celular quiere entrar a un rol ocupado, o ya lo sacaron. */
  readonly entrada = signal<EstadoDeEntrada>({ fase: 'normal' });
  /** R-SAL-15: esta pantalla grande fue reemplazada por otra de la misma sala. */
  readonly pantallaReemplazada = signal(false);
  /** R-SAL-13: otro celular quiere el rol de este (aviso «¿Dejar entrar?»). */
  readonly solicitud = signal<SolicitudPendiente | null>(null);
  /** R-SAL-14: quien espera entrar es el dueño de la cuenta y puede tomar el control. */
  readonly puedeTomar = signal(false);
  /** R-SAL-16: hasta cuándo (hora del servidor, ms) este celular tiene activado «No molestar»; null si no. */
  readonly noMolestarHastaMs = signal<number | null>(null);
  private temporizadorNoMolestar: ReturnType<typeof setTimeout> | null = null;
  readonly toma = signal<TomaDeControl>('ninguno');
  private rechazos = 0;
  private libresSeguidos = 0;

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
        solicitud: (s) => this.recibirSolicitud(s),
        solicitudCancelada: () => this.solicitud.set(null),
        entradaResuelta: (r) => this.entradaResuelta(r),
        desplazado: (m) => this.fueDesplazado(m),
      });
    }
    await this.unirse();
  }

  /**
   * Acepta una vista si es del rol y más nueva que la última. Devuelve si la aceptó.
   * Otra `epoca` = el servidor reinició: el `seq` vuelve a contar y la vista se acepta.
   * `completa` (la respuesta de `Unirse`) reemplaza la vista actual, salvo que sea más vieja que la última de la misma
   * época: si el evento `Vista` N+1 llegó antes que la respuesta N de `Unirse`, la respuesta no hace retroceder el estado.
   */
  recibir(sobre: SobreVista, completa = false): boolean {
    if (sobre.tipo !== this.rol) return false;
    if (this.partidaId && sobre.payload.comun.partidaId !== this.partidaId) return false;
    const mismaEpoca = sobre.epoca === this.ultimaEpoca;
    if (mismaEpoca && (completa ? sobre.seq < this.ultimoSeq : sobre.seq <= this.ultimoSeq)) return false;
    this.ultimaEpoca = sobre.epoca;
    this.ultimoSeq = sobre.seq;
    const ahora = sobre.payload.comun.ahoraEpochMs;
    if (typeof ahora === 'number') this.relojServidor.conVista(ahora);
    // Antes de publicar la vista, para que quien reacciona a `sobre` ya vea el contador nuevo.
    if (completa) this.entregasCompletas.update((n) => n + 1);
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
    } catch (e) {
      if (e instanceof ErrorDelServidor) {
        this.mostrarAviso({ tipo: 'Error', titulo: TEXTOS.errorServidor, detalle: e.message });
        // "Primero llama a Unirse": el servidor perdió nuestra conexión al grupo; nos volvemos a unir.
        if (/unirse/i.test(e.message)) void this.unirse();
        return null;
      }
      this.mostrarAviso({ tipo: 'Error', titulo: TEXTOS.errorRed.titulo, detalle: TEXTOS.errorRed.detalle });
      return null;
    } finally {
      this.pendiente.set(null);
    }
  }

  /**
   * El tablero avisa si ya activó el sonido (D-51). Se recuerda y se repite al volver a `Unirse` (el servidor cuenta cada
   * conexión nueva como sin sonido); si la red falla, se reenvía al reconectar. Solo informa: nunca bloquea nada.
   */
  async informarSonido(activo: boolean): Promise<void> {
    this.sonidoInformado = activo;
    await this.enviarSonido();
  }

  cerrarAviso() {
    this.aviso.set(null);
  }

  ngOnDestroy(): void {
    this.destruido = true;
    if (this.temporizadorUnirse) clearTimeout(this.temporizadorUnirse);
    this.liberarEsperas();
    if (this.temporizadorAviso) clearTimeout(this.temporizadorAviso);
    if (this.temporizadorNoMolestar) clearTimeout(this.temporizadorNoMolestar);
    void this.fuente.desconectar();
  }

  // ---------- internos ----------

  private async enviarConReintento(sobre: SobreComando): Promise<ResultadoComando> {
    let ultimoError: unknown;
    for (let intento = 0; intento < MAX_INTENTOS && !this.destruido; intento++) {
      try {
        return await this.fuente.enviar(sobre);
      } catch (e) {
        // Lo que el servidor decidió no cambia por insistir; solo se reintenta la red (o si el servidor lo pide).
        if (e instanceof ErrorDelServidor && !e.reintentable) throw e;
        ultimoError = e;
        await this.esperar(esperaEntreIntentos(intento));
        await this.esperarConexion();
      }
    }
    throw ultimoError;
  }

  private esperar(ms: number): Promise<void> {
    return new Promise((r) => setTimeout(r, ms));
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
    if (estado === 'reconectando') {
      this.esperandoVistaNueva.set(true);
      // R-SAL-16: la conexión nueva empieza sin «No molestar» (el servidor lo reinicia).
      this.fijarNoMolestar(null);
    }
    if (estado === 'conectado') {
      this.liberarEsperas();
      // Al reconectar la petición anterior ya no existe en el servidor: se vuelve a intentar desde cero.
      const fase = this.entrada().fase;
      if (previo === 'reconectando' && (fase === 'esperando' || fase === 'ocupado')) {
        this.puedeTomar.set(false);
        this.toma.set('ninguno');
        this.entrada.set({ fase: 'normal' });
      }
      if (previo === 'reconectando' && this.partidaId) void this.unirse();
    }
  }

  private async unirse() {
    if (this.temporizadorUnirse) clearTimeout(this.temporizadorUnirse);
    this.temporizadorUnirse = null;
    if (!this.partidaId || !this.rol || this.destruido) return;
    // Pidiendo entrar, rechazado o desplazado: no se une solo (sería pedir entrar una y otra vez al que ya está).
    if (this.entrada().fase !== 'normal') return;
    const partida = this.partidaId;
    this.esperandoVistaNueva.set(true);
    try {
      const sobre = await this.fuente.unirse(partida, this.rol);
      if (this.destruido || partida !== this.partidaId) return;
      // La vista de Unirse es la completa: reemplaza a la actual salvo que ya haya llegado una más nueva.
      this.recibir(sobre, true);
      this.esperandoVistaNueva.set(false);
      // El rol estaba libre: la toma que el admin confirmó ya no hace falta.
      if (this.rol === 'Staff' || this.rol === 'Presentador') consumirTomaPendiente(this.rol);
      if (this.sonidoInformado) void this.enviarSonido();
    } catch (e) {
      if (this.destruido || partida !== this.partidaId) return;
      if (e instanceof ErrorDelServidor && e.codigo === 'NoPermitido') {
        this.sinPermiso.set(true);
        return;
      }
      if (e instanceof ErrorDelServidor && e.codigo === 'Desplazado') {
        this.entrada.set({ fase: 'organizador' });
        return;
      }
      if (e instanceof ErrorDelServidor && e.codigo === 'Ocupado') {
        await this.pedirEntrada();
        return;
      }
      // Sigue bloqueado y vuelve a intentar en un momento (una sola cadena de reintentos).
      this.temporizadorUnirse = setTimeout(() => void this.unirse(), REINTENTO_UNIRSE_MS);
    }
  }

  /** Otro celular ya es el árbitro (o el presentador): se le pide entrar y se espera su respuesta o el plazo. */
  private async pedirEntrada() {
    const rol = this.rol;
    if ((rol !== 'Staff' && rol !== 'Presentador') || this.destruido) return;
    try {
      const r = await this.fuente.pedirEntrada(rol);
      if (this.destruido) return;
      if (r.estado === 'Libre') {
        // Se liberó mientras tanto. Con tope: si siguiera «ocupado» y «libre» en vuelta, no se queda dando vueltas.
        if (++this.libresSeguidos <= 3) void this.unirse();
        return;
      }
      if (r.estado === 'NoAtiende') {
        this.libresSeguidos = 0;
        this.puedeTomar.set(r.puedeTomar === true);
        this.entrada.set({ fase: 'noAtiende', hastaMs: Date.parse(r.vence ?? '') });
        return;
      }
      if (r.estado === 'Desalojado') {
        this.puedeTomar.set(false);
        this.entrada.set({ fase: 'organizador' });
        return;
      }
      this.libresSeguidos = 0;
      this.puedeTomar.set(r.puedeTomar === true);
      this.entrada.set(r.estado === 'Ocupado' ? { fase: 'ocupado' } : { fase: 'esperando', venceMs: Date.parse(r.vence ?? '') });
      // R-ADM-22: el admin ya confirmó «Tomar el control» en Sesiones activas: se toma sin volver a preguntar.
      if (r.puedeTomar === true && consumirTomaPendiente(rol)) void this.tomarControl();
    } catch {
      if (!this.destruido) this.temporizadorUnirse = setTimeout(() => void this.unirse(), REINTENTO_UNIRSE_MS);
    }
  }

  private recibirSolicitud(s: SolicitudDeEntrada) {
    this.solicitud.set({ rol: s.rol, venceMs: Date.parse(s.vence) });
  }

  private entradaResuelta(r: ResultadoDeEntrada) {
    if (this.entrada().fase !== 'esperando') return;
    this.toma.set('ninguno');
    if (r === 'Desplazada') {
      this.entrada.set({ fase: 'tomado' });
    } else if (r === 'Permitida' || r === 'Vencida') {
      this.rechazos = 0;
      this.entrada.set({ fase: 'normal' });
      void this.unirse();
    } else if (r === 'Rechazada') {
      this.rechazos++;
      this.entrada.set(
        this.rechazos >= RECHAZOS_PARA_CERRAR ? { fase: 'cerrado' } : { fase: 'rechazado', hastaMs: Date.now() + ESPERA_TRAS_RECHAZO_MS },
      );
    } else {
      this.entrada.set({ fase: 'normal' });
    }
  }

  private fueDesplazado(motivo: MotivoDeDesplazo) {
    this.solicitud.set(null);
    // R-SAL-15: otra pantalla grande ocupó la sala. Esta se queda quieta (fase «desplazado» impide volver a entrar sola
    // y pelearse el lugar) y la tele avisa; un toque la vuelve a poner.
    this.pantallaReemplazada.set(motivo === 'Pantalla');
    this.entrada.set({ fase: motivo === 'Organizador' ? 'organizador' : 'desplazado' });
    this.fijarNoMolestar(null);
  }

  /** R-SAL-14: abre la ventana «¿Tomar el control?» (solo si el servidor dijo que quien pregunta es el dueño). */
  pedirTomarControl(): void {
    if (this.puedeTomar() && this.toma() !== 'tomando') this.toma.set('confirmando');
  }

  cancelarTomarControl(): void {
    if (this.toma() !== 'tomando') this.toma.set('ninguno');
  }

  /**
   * R-SAL-14: el dueño toma el rol sin esperar. Un solo toque cuenta (mientras está «tomando» no se repite).
   * Con `Tomado` ya es el titular: se une. Si falla la red queda en `error` para reintentar.
   */
  async tomarControl(): Promise<void> {
    const rol = this.rolDeEntrada();
    if (!rol || this.toma() === 'tomando' || this.destruido) return;
    this.toma.set('tomando');
    try {
      const r = await this.fuente.tomarControl(rol);
      if (this.destruido) return;
      if (r.estado !== 'Tomado') {
        this.puedeTomar.set(false);
        this.toma.set('ninguno');
        return;
      }
      this.toma.set('ninguno');
      this.puedeTomar.set(false);
      this.rechazos = 0;
      this.libresSeguidos = 0;
      // Si esperaba, el servidor también manda «Permitida»: la que llegue primero se une y la otra ya no encuentra la fase.
      this.entrada.set({ fase: 'normal' });
      await this.unirse();
    } catch (e) {
      if (this.destruido) return;
      this.toma.set(e instanceof ErrorDelServidor && e.codigo === 'NoPermitido' ? 'ninguno' : 'error');
    }
  }

  /** El que ya está contesta el aviso de otro celular. */
  async responderSolicitud(permitir: boolean): Promise<void> {
    this.solicitud.set(null);
    try {
      await this.fuente.responderEntrada(permitir);
    } catch {
      /* si no llegó, el plazo decide */
    }
  }

  /**
   * R-SAL-16: activa o apaga «No molestar 10 min» de este celular. Devuelve si quedó como se pidió; si falla la red
   * no cambia nada. Al vencer, el interruptor se apaga solo (el servidor ya dejó de rechazar).
   */
  async noMolestar(activo: boolean): Promise<boolean> {
    const rol = this.rol;
    if ((rol !== 'Staff' && rol !== 'Presentador') || this.destruido) return false;
    try {
      const r = await this.fuente.noMolestar(rol, activo);
      if (this.destruido) return false;
      this.fijarNoMolestar(r.activo && r.hasta ? Date.parse(r.hasta) : null);
      return true;
    } catch {
      return false;
    }
  }

  private fijarNoMolestar(hastaMs: number | null) {
    if (this.temporizadorNoMolestar) clearTimeout(this.temporizadorNoMolestar);
    this.temporizadorNoMolestar = null;
    this.noMolestarHastaMs.set(hastaMs);
    if (hastaMs !== null) {
      const falta = Math.max(0, hastaMs - this.relojServidor.ahora());
      this.temporizadorNoMolestar = setTimeout(() => this.noMolestarHastaMs.set(null), falta);
    }
  }

  /** El que esperaba se arrepiente. */
  async cancelarEspera(): Promise<void> {
    try {
      await this.fuente.cancelarEntrada();
    } catch {
      /* al cerrar la conexión el servidor también lo cancela */
    }
  }

  /** «Pedir otra vez» / «Pedir de vuelta»: vuelve a intentar entrar (el servidor vuelve a preguntar al que está). */
  pedirOtraVez(): void {
    this.libresSeguidos = 0;
    this.pantallaReemplazada.set(false);
    this.entrada.set({ fase: 'normal' });
    void this.unirse();
  }

  /** El rol que se pide, para los textos («árbitro» o «presentador»). */
  rolDeEntrada(): 'Staff' | 'Presentador' | null {
    return this.rol === 'Staff' || this.rol === 'Presentador' ? this.rol : null;
  }

  private async enviarSonido(): Promise<void> {
    if (this.rol !== 'Tablero' || !this.partidaId || this.destruido || this.transporte() !== 'conectado') return;
    try {
      await this.fuente.informarSonido(this.sonidoInformado);
    } catch {
      /* solo informa: al volver a unirse se reenvía */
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
