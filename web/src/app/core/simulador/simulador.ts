import {
  AvisoServidor,
  PartidaNueva,
  ResultadoComando,
  RolPantalla,
  SobreComando,
  SobreVista,
  TipoComando,
} from '../contratos';
import { FuenteDeVistas, OyenteDeVistas } from '../fuente-de-vistas';
import { nuevoCommandId } from '../uuid';
import { BancoSimulado, barajar } from './banco-simulado';
import {
  decidir,
  EstadoSim,
  crearEstado,
  pausaDelSistema,
  vencerReloj,
  vistaPresentador,
  vistaStaff,
  vistaTablero,
} from './motor-simulado';

/** Partida de ejemplo de docs/03-reglas-del-juego.md §3. */
export const PARTIDA_EJEMPLO: PartidaNueva = {
  equipoA: { nombre: 'Los Tamaleros', integrantes: ['Luis', 'Ana', 'Beto'] },
  equipoB: { nombre: 'Las Pozoleras', integrantes: ['Carmen', 'Diana', 'Elena'] },
  multiplicadores: [1, 1, 2, 3],
  modoManual: false, // el guion de demostración usa "Ya repitió" y relojes
};

type Paso = [TipoComando, object?];

/** Guion de la partida de ejemplo. Cada escena es el número de pasos que hay que aplicar. */
export const GUION_DEMO: Paso[] = [
  ['EmpezarPartida'], // 1 reglas (ronda 0)
  ['SiguienteRonda'], // cara a cara ronda 1
  ['MarcarPrimero', { equipo: 'A' }], // 2
  ['ResponderCara', { numero: 2 }], // 3 PONCHE, contesta el rival
  ['ResponderCara', { numero: null }], // 4 control para A
  ['YaRepeti'], // 5
  ['Revelar', { numero: 1 }], // 6 TAMALES
  ['YaRepeti'], // 7
  ['MarcarX'], // 8
  ['YaRepeti'], // 9
  ['MarcarX'], // 10
  ['YaRepeti'], // 11
  ['MarcarX'], // 12 robo
  ['ResponderRobo', { numero: null }], // 14 fin de ronda: el servidor reparte; faltan 4 respuestas por mostrar
  ['RevelarRestantes'], // 15 el staff muestra lo que faltó (D-38)
  ['SiguienteRonda'], // 16 ronda 2
];

export const ESCENAS: Record<string, number> = {
  bienvenida: 0,
  reglas: 1,
  cara: 2,
  responde: 3,
  rival: 4,
  control: 5,
  turno: 6,
  ronda: 7,
  x: 9,
  robo: 13,
  fin: 14,
  reparto: 14,
  'fin-completo': 15,
  ronda2: 16,
};

let contadorPartidas = 0;

/**
 * Servidor de juguete en el navegador. NO es el motor: solo sirve para desarrollar pantallas y para demos.
 * Si hay varias pestañas abiertas, se sincronizan por BroadcastChannel (cada una aplica los mismos comandos).
 */
export class SimuladorJuego {
  private estado: EstadoSim | null = null;
  private readonly oyentes = new Set<OyenteDeVistas>();
  private readonly seq: Record<RolPantalla, number> = { Tablero: 0, Staff: 0, Presentador: 0 };
  private readonly procesados = new Map<string, ResultadoComando>();
  private temporizador: ReturnType<typeof setTimeout> | null = null;
  private canal: BroadcastChannel | null = null;
  /** Cambia en cada "arranque" del servidor de juguete (como el Guid del servidor real). */
  readonly epoca = nuevoCommandId();
  /** Preguntas editables (/api/preguntas simulado). La siguiente partida usa su estado actual (D-40). */
  readonly banco = new BancoSimulado();
  /** Si el tablero (simulado) activó el sonido; lo que ve el staff en `tablero` (D-51). */
  private sonidoDelTablero = false;

  constructor(
    private readonly opciones: { latenciaMs?: number; ahora?: () => number; sincronizar?: boolean } = {},
  ) {
    if (opciones.sincronizar && typeof BroadcastChannel !== 'undefined') {
      this.canal = new BroadcastChannel('cien-chamacos-demo');
      this.canal.onmessage = (m) => this.alMensaje(m.data);
      this.canal.postMessage({ tipo: 'hola' });
    }
  }

  get partidaId(): string | null {
    return this.estado?.partidaId ?? null;
  }

  /** Para pruebas. */
  get estadoActual(): EstadoSim | null {
    return this.estado;
  }

  private ahora(): number {
    return this.opciones.ahora?.() ?? Date.now();
  }

  crearPartida(nueva: PartidaNueva, id = `demo-${++contadorPartidas}`): string {
    // D-43: con ordenAleatorio la copia de la partida se baraja al crearla (fuera del motor simulado). Sin el campo se
    // respeta el orden del banco: las demos y las pruebas dependen de él (el servidor real, sin el campo, baraja).
    const banco = this.banco.paraPartida();
    this.cambiar(crearEstado(id, nueva, nueva.ordenAleatorio && banco ? barajar(banco) : banco));
    this.procesados.clear();
    this.difundir({ tipo: 'estado', estado: this.estado });
    return id;
  }

  /** Aplica los primeros `pasos` del guion de ejemplo (para demos y capturas). */
  irAEscena(pasos: number) {
    if (!this.estado) this.crearPartida(PARTIDA_EJEMPLO);
    for (const [tipo, payload] of GUION_DEMO.slice(0, pasos)) {
      this.aplicarLocal({ tipo, payload: (payload ?? {}) as never, commandId: nuevoCommandId(), turnoId: null });
    }
    this.difundir({ tipo: 'estado', estado: this.estado });
  }

  /** Escenas que el guion no alcanza (desempate, ganador…). Solo para demos y capturas. */
  irAEscenaEspecial(nombre: string): boolean {
    const base = () => {
      this.estado = null;
      this.crearPartida(PARTIDA_EJEMPLO);
      this.irAEscena(16);
    };
    const ajustar = (cambios: Partial<EstadoSim>) => {
      this.cambiar({ ...this.estado!, ...cambios, version: this.estado!.version + 1, turnoId: this.estado!.turnoId + 1 });
      this.difundir({ tipo: 'estado', estado: this.estado });
    };
    switch (nombre) {
      case 'desempate':
      case 'desempate-cara':
      case 'sorteo': {
        base();
        const cara = { paso: 'EsperandoBoton' as const, primero: null, puntosPrimero: null, ciclo: 1, topes: 0 };
        ajustar({
          fase: 'Desempate', ronda: 4, marcador: { A: 412, B: 412 }, pregunta: 6, reveladas: [], valeCero: [], banco: 0,
          enControl: null, reparto: null, pasoControl: null, desempatePregunta: 1,
          cara: nombre === 'sorteo' ? { ...cara, paso: 'Sorteo' } : nombre === 'desempate-cara' ? { ...cara, paso: 'RespondePrimero', primero: 'A' } : cara,
        });
        return true;
      }
      case 'ganador':
        base();
        ajustar({ fase: 'Terminada', ronda: 4, ganador: 'A', marcador: { A: 412, B: 356 }, reloj: null, cara: null, reparto: null });
        return true;
      case 'abandonada':
        base();
        ajustar({ fase: 'Abandonada', reloj: null });
        return true;
      case 'muerte-subita':
        this.irAEscena(2);
        ajustar({
          cara: { paso: 'MuerteSubita', primero: 'A', puntosPrimero: null, ciclo: 1, topes: 0 },
          intentos: [
            { equipo: 'A', jugador: 'Luis', numero: null },
            { equipo: 'B', jugador: 'Carmen', numero: null },
          ],
        });
        return true;
      case 'pausa':
        this.irAEscena(7);
        this.pausarPorSistema('Operativa');
        return true;
      case 'pausa-sistema':
        this.irAEscena(7);
        this.pausarPorSistema('Sistema');
        return true;
      case 'aviso':
        this.irAEscena(6);
        ajustar({ reloj: { ...this.estado!.reloj!, vencido: true, vence: this.ahora() }, aviso: 'Luis no respondió en 5 segundos' });
        return true;
    }
    return false;
  }

  pausarPorSistema(tipo: 'Operativa' | 'Sistema' | 'Recuperada' = 'Sistema') {
    if (!this.estado) return;
    this.cambiar(pausaDelSistema(this.estado, this.ahora(), tipo));
    this.difundir({ tipo: 'estado', estado: this.estado });
  }

  suscribir(oyente: OyenteDeVistas): () => void {
    this.oyentes.add(oyente);
    return () => this.oyentes.delete(oyente);
  }

  vista(rol: RolPantalla): SobreVista {
    if (!this.estado) throw new Error('No hay partida');
    const payload =
      rol === 'Tablero'
        ? vistaTablero(this.estado)
        : rol === 'Staff'
          ? { ...vistaStaff(this.estado), tablero: { conectado: true, sonidoActivo: this.sonidoDelTablero } }
          : vistaPresentador(this.estado);
    return { tipo: rol, epoca: this.epoca, seq: this.seq[rol], payload } as SobreVista;
  }

  /** El tablero dice si activó el sonido (D-51); el staff recibe su vista nueva. */
  informarSonido(activo: boolean) {
    if (this.sonidoDelTablero === activo) return;
    this.sonidoDelTablero = activo;
    if (!this.estado) return;
    this.seq.Staff += 1;
    const sobre = this.vista('Staff');
    for (const o of this.oyentes) o.vista(sobre);
  }

  async enviar(sobre: SobreComando): Promise<ResultadoComando> {
    await new Promise((r) => setTimeout(r, this.opciones.latenciaMs ?? 0));
    const resultado = this.aplicarLocal(sobre);
    if (resultado.aceptado) this.difundir({ tipo: 'comando', sobre, ahora: this.ahora() });
    return resultado;
  }

  private aplicarLocal(sobre: SobreComando, ahora = this.ahora()): ResultadoComando {
    const previo = this.procesados.get(sobre.commandId);
    if (previo) return previo;
    if (!this.estado) return { aceptado: false, rechazo: { codigo: 'EstadoInvalido', mensaje: 'Sin partida' }, version: 0 };
    const d = decidir(this.estado, sobre, ahora);
    this.procesados.set(sobre.commandId, d.resultado);
    if (d.resultado.aceptado) {
      this.cambiar(d.estado);
      if (d.avisoDeshacer) this.avisar({ tipo: 'Deshacer', texto: d.avisoDeshacer });
    }
    return d.resultado;
  }

  private cambiar(estado: EstadoSim) {
    this.estado = estado;
    for (const rol of ['Tablero', 'Staff', 'Presentador'] as RolPantalla[]) {
      this.seq[rol] += 1;
      const sobre = this.vista(rol);
      for (const o of this.oyentes) o.vista(sobre);
    }
    this.programarReloj();
  }

  private avisar(aviso: AvisoServidor) {
    for (const o of this.oyentes) o.aviso(aviso);
  }

  private programarReloj() {
    if (this.temporizador) clearTimeout(this.temporizador);
    this.temporizador = null;
    const r = this.estado?.reloj;
    if (!r || r.vence === null || r.vencido || this.estado?.pausa) return;
    const generacion = r.generacion;
    this.temporizador = setTimeout(() => {
      const nuevo = this.estado && vencerReloj(this.estado, generacion);
      if (nuevo) this.cambiar(nuevo);
    }, Math.max(0, r.vence - this.ahora()));
  }

  // ---------- Sincronía entre pestañas ----------

  private difundir(mensaje: object) {
    this.canal?.postMessage(mensaje);
  }

  private alMensaje(m: { tipo: string; estado?: EstadoSim; sobre?: SobreComando; ahora?: number }) {
    if (m.tipo === 'hola' && this.estado) this.difundir({ tipo: 'estado', estado: this.estado });
    if (m.tipo === 'estado' && m.estado && (!this.estado || this.estado.partidaId !== m.estado.partidaId || m.estado.version > this.estado.version)) {
      this.cambiar(m.estado);
    }
    if (m.tipo === 'comando' && m.sobre) this.aplicarLocal(m.sobre, m.ahora);
  }

  cerrar() {
    if (this.temporizador) clearTimeout(this.temporizador);
    this.canal?.close();
    this.oyentes.clear();
  }
}

/** `FuenteDeVistas` sobre el simulador (para `?demo=1` y pruebas). */
export class FuenteSimulada implements FuenteDeVistas {
  private quitar: (() => void) | null = null;

  constructor(readonly simulador: SimuladorJuego) {}

  async conectar(oyente: OyenteDeVistas): Promise<void> {
    this.quitar = this.simulador.suscribir(oyente);
    oyente.estado('conectado');
  }

  async unirse(_partidaId: string, rol: RolPantalla): Promise<SobreVista> {
    return this.simulador.vista(rol);
  }

  enviar<T extends TipoComando>(sobre: SobreComando<T>): Promise<ResultadoComando> {
    return this.simulador.enviar(sobre as SobreComando);
  }

  async informarSonido(activo: boolean): Promise<void> {
    this.simulador.informarSonido(activo);
  }

  // El simulador tiene un solo celular por rol: nunca hay otro que pida entrar.
  async pedirEntrada(): Promise<{ estado: 'Libre'; vence: null }> {
    return { estado: 'Libre', vence: null };
  }

  // Sin otro celular: «No molestar» no cambia nada, pero se puede probar el interruptor.
  async noMolestar(_rol: 'Staff' | 'Presentador', activo: boolean): Promise<{ activo: boolean; hasta: string | null }> {
    return { activo, hasta: activo ? new Date(Date.now() + 600_000).toISOString() : null };
  }

  responderEntrada(): Promise<void> {
    return Promise.resolve();
  }

  // Sin cuentas ni otro celular: nadie a quien quitarle el control.
  async tomarControl(): Promise<{ estado: 'NoEsDueno' }> {
    return { estado: 'NoEsDueno' };
  }

  cancelarEntrada(): Promise<void> {
    return Promise.resolve();
  }

  async desconectar(): Promise<void> {
    this.quitar?.();
  }
}

