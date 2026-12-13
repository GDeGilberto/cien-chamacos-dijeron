// Motor SIMULADO para desarrollo y demos. No es el motor real (src/Domain):
// sigue las reglas a grandes rasgos para que las pantallas tengan algo que mostrar.
import { MUSICA_POR_DEFECTO } from '../musica';
import {
  AudioVista,
  CasillaVista,
  Equipo,
  EquipoVista,
  FalloVista,
  Fase,
  FASES_TERMINALES,
  PartidaNueva,
  PasoCara,
  PasoControl,
  IntentoVista,
  PayloadsComando,
  PreguntaLibreVista,
  ResultadoComando,
  RelojVista,
  rival,
  SobreComando,
  TipoComando,
  TipoPausa,
  TipoReloj,
  VistaComun,
  VistaPresentador,
  VistaStaff,
  VistaTablero,
} from '../contratos';
import { AVATAR_POR_DEFECTO, AVATARES, COLOR_POR_DEFECTO, COLORES } from '../apariencia';
import { INDICE_DESEMPATE, INDICE_REEMPLAZO, PREGUNTAS_DEMO, PreguntaSim } from './preguntas-demo';

const R5 = 5000;
const R10 = 10000;
const MAS_TIEMPO = 5000;

export interface RelojSim {
  tipo: TipoReloj;
  vence: number | null;
  restante: number | null;
  masTiempo: boolean;
  vencido: boolean;
  generacion: number;
}

export interface CaraSim {
  paso: PasoCara;
  primero: Equipo | null;
  /** Puntos que sacó el primero; null = "No está" o todavía no responde. */
  puntosPrimero: number | null;
  ciclo: number;
  topes: number;
  /** R-CAC-15, D-52: pasaron 3 ciclos de muerte súbita sin acierto y el staff debe decidir si cambia la pregunta. Sin reloj. */
  cambioPendiente?: boolean;
}

export interface EstadoSim {
  partidaId: string;
  equipos: Record<Equipo, { nombre: string; integrantes: string[]; avatar: string; color: string }>;
  multiplicadores: number[];
  preguntas: PreguntaSim[];
  fase: Fase;
  /** 0 antes de la ronda 1. Con `empezada`, la pantalla "Reglas" (D-28). */
  ronda: number;
  empezada: boolean;
  pregunta: number | null;
  reemplazosUsados: number;
  /** R-CAC-14: ciclos de muerte súbita antes de cambiar la pregunta; null = nunca (por defecto). */
  ciclosMuerteSubita: number | null;
  /** D-49: id de la canción de la partida. */
  musica: string;
  desempatePregunta: number;
  reveladas: number[];
  /** Restantes que el staff ya mostró en el tablero (FinRonda); valen 0 y no están en `reveladas` (R-BAN-03, D-38). */
  valeCero: number[];
  /** Cuenta de fallos de toda la partida y el último (D-39); el id no se reutiliza ni al deshacer. */
  fallos: number;
  ultimoFallo: FalloVista | null;
  /** Sonido del tablero fijado por el staff (D-41); null si no lo tocó. */
  audio: AudioVista | null;
  xs: number;
  banco: number;
  enControl: Equipo | null;
  marcador: Record<Equipo, number>;
  cara: CaraSim | null;
  /** Intentos del cara a cara en la pregunta actual (para `comun.intentos`). */
  intentos: { equipo: Equipo; jugador: string; numero: number | null }[];
  pasoControl: PasoControl | null;
  turno: Record<Equipo, number>;
  filaCara: Record<Equipo, number>;
  reloj: RelojSim | null;
  pausa: TipoPausa | null;
  ganador: Equipo | null;
  modoManual: boolean;
  /** Ojo de la pregunta: el tablero la muestra en el cara a cara y el desempate (D-45). Nace oculta con cada pregunta. */
  preguntaEnTablero: boolean;
  /** Reparto automático al cerrar la ronda (R-BAN-02): a quién se dio el banco; el staff puede corregirlo. */
  reparto: { beneficiario: Equipo } | null;
  turnoId: number;
  version: number;
  ultimaAccion: string | null;
  aviso: string | null;
  /** Como `EstadoPartida.Anuncio`: "¡Otra vez!" o "Se deshizo: …"; dura hasta la siguiente acción. */
  anuncio: string | null;
  anterior: EstadoSim | null;
}

export interface Decision {
  estado: EstadoSim;
  resultado: ResultadoComando;
  avisoDeshacer?: string;
}

/** Comandos que no dependen del turno: no se rechazan por TurnoObsoleto. */
const SIN_TURNO: TipoComando[] = ['Pausar', 'Reanudar', 'TerminarPartida', 'CambiarModoManual', 'AjustarAudio', 'Deshacer'];
/** Comandos que no se pueden deshacer ni dejan algo que deshacer. */
const NO_DESHACIBLES: TipoComando[] = [
  'Pausar',
  'Reanudar',
  'CambiarModoManual',
  'AlternarPreguntaEnTablero',
  'AjustarAudio',
  'Deshacer',
  'ConfirmarReparto',
  'AjustarMarcador',
  'SiguienteRonda',
  'EmpezarPartida',
  'TerminarPartida',
  'LanzarMoneda',
  'RelojVencido',
];

/** No cuentan como acción: conservan el Deshacer que había. Mostrar restantes tampoco cambia el turnoId (D-23, D-38). */
const SIN_ACCION: TipoComando[] = [
  'Pausar',
  'Reanudar',
  'CambiarModoManual',
  'AlternarPreguntaEnTablero',
  'AjustarAudio',
  'RevelarRestante',
  'RevelarRestantes',
];
const SIN_TURNO_NUEVO: TipoComando[] = SIN_ACCION;

/** R-CAC-15, D-52: ciclos de muerte súbita sin acierto antes de preguntar al staff si cambia la pregunta. */
const CICLOS_PARA_PREGUNTAR = 3;

/** Lo que ve el staff mientras no haya tocado el sonido (igual que AudioVista.Inicial en C#). */
export const AUDIO_INICIAL: AudioVista = { volumen: 70, silenciado: false, musica: true, efectos: true, volumenMusica: 100 };

/** Como el servidor (D-48): lo no elegido se completa con el de por defecto del equipo o, si el rival ya lo tomó, con el primero libre. */
function apariencia(nueva: PartidaNueva, q: Equipo): { avatar: string; color: string } {
  const propio = q === 'A' ? nueva.equipoA : nueva.equipoB;
  const libre = (pedido: string | undefined, lista: readonly string[], ocupado: string | undefined, porDefecto: string) =>
    pedido ?? (porDefecto !== ocupado ? porDefecto : (lista.find((v) => v !== ocupado) ?? porDefecto));
  const avatarA = libre(nueva.equipoA.avatar, AVATARES, nueva.equipoB.avatar, AVATAR_POR_DEFECTO.A);
  const colorA = libre(nueva.equipoA.color, COLORES.map((c) => c.id), nueva.equipoB.color, COLOR_POR_DEFECTO.A);
  if (q === 'A') return { avatar: avatarA, color: colorA };
  return {
    avatar: libre(propio.avatar, AVATARES, avatarA, AVATAR_POR_DEFECTO.B),
    color: libre(propio.color, COLORES.map((c) => c.id), colorA, COLOR_POR_DEFECTO.B),
  };
}

export function crearEstado(partidaId: string, nueva: PartidaNueva, preguntas = PREGUNTAS_DEMO): EstadoSim {
  return {
    partidaId,
    equipos: {
      A: { nombre: nueva.equipoA.nombre, integrantes: [...nueva.equipoA.integrantes], ...apariencia(nueva, 'A') },
      B: { nombre: nueva.equipoB.nombre, integrantes: [...nueva.equipoB.integrantes], ...apariencia(nueva, 'B') },
    },
    multiplicadores: nueva.multiplicadores?.length ? [...nueva.multiplicadores] : [1, 1, 2, 3],
    preguntas,
    fase: 'Preparando',
    ronda: 0,
    empezada: false,
    pregunta: null,
    reemplazosUsados: 0,
    ciclosMuerteSubita: nueva.ciclosMuerteSubita ?? null,
    musica: nueva.musica ?? MUSICA_POR_DEFECTO,
    desempatePregunta: 0,
    reveladas: [],
    valeCero: [],
    fallos: 0,
    ultimoFallo: null,
    audio: null,
    xs: 0,
    banco: 0,
    enControl: null,
    marcador: { A: 0, B: 0 },
    cara: null,
    intentos: [],
    pasoControl: null,
    turno: { A: 0, B: 0 },
    filaCara: { A: 0, B: 0 },
    reloj: null,
    pausa: null,
    ganador: null,
    modoManual: nueva.modoManual ?? true, // D-44: sin relojes por defecto
    preguntaEnTablero: false,
    reparto: null,
    anuncio: null,
    turnoId: 1,
    version: 0,
    ultimaAccion: null,
    aviso: null,
    anterior: null,
  };
}

// ---------- Ayudas ----------

const terminal = (e: EstadoSim) => FASES_TERMINALES.includes(e.fase);
const enCara = (e: EstadoSim) => e.fase === 'CaraACara' || e.fase === 'Desempate';
const mult = (e: EstadoSim) => (e.fase === 'Desempate' ? 1 : (e.multiplicadores[e.ronda - 1] ?? 1));
const preguntaActual = (e: EstadoSim): PreguntaSim | null => (e.pregunta === null ? null : e.preguntas[e.pregunta]);

function jugador(e: EstadoSim, equipo: Equipo, indice: number): string | null {
  const lista = e.equipos[equipo].integrantes;
  return lista.length ? lista[indice % lista.length] : null;
}

/** Quién está respondiendo en el cara a cara ahora (primero o rival; en la muerte súbita, alternan desde el primero). */
function respondeEnCara(e: EstadoSim): Equipo | null {
  if (!e.cara?.primero) return null;
  if (e.cara.paso === 'MuerteSubita') return e.intentos.length % 2 === 0 ? e.cara.primero : rival(e.cara.primero);
  return e.cara.paso === 'RespondeRival' ? rival(e.cara.primero) : e.cara.primero;
}

function jugadorEnTurno(e: EstadoSim, equipo: Equipo): string | null {
  // Como el servidor (Proyector.JugadorVisible): con el volado nadie está al frente.
  if (enCara(e) && e.cara?.paso === 'Sorteo') return null;
  if (enCara(e) || e.fase === 'Preparando') return jugador(e, equipo, e.filaCara[equipo]);
  if (e.fase === 'Control' && e.enControl === equipo) return jugador(e, equipo, e.turno[equipo]);
  if (e.fase === 'Robo' && e.enControl && rival(e.enControl) === equipo) return jugador(e, equipo, e.turno[equipo]);
  return null;
}

function nuevoReloj(e: EstadoSim, tipo: TipoReloj, ahora: number, ms: number): RelojSim | null {
  if (e.modoManual) return null;
  return { tipo, vence: ahora + ms, restante: null, masTiempo: false, vencido: false, generacion: e.version + 1 };
}

function respuesta(e: EstadoSim, numero: number) {
  return preguntaActual(e)?.respuestas.find((r) => r.numero === numero) ?? null;
}

function revelar(e: EstadoSim, numero: number, sumar = true): number {
  const r = respuesta(e, numero);
  if (!r || e.reveladas.includes(numero)) return 0;
  e.reveladas.push(numero);
  if (sumar) e.banco += r.puntos * mult(e);
  return r.puntos;
}

function todasReveladas(e: EstadoSim): boolean {
  return (preguntaActual(e)?.respuestas.length ?? 0) === e.reveladas.length;
}

function abrirCara(e: EstadoSim, pregunta: number, ciclo = 1, topes = 0) {
  e.pregunta = pregunta;
  e.reveladas = [];
  e.valeCero = [];
  e.banco = 0;
  e.xs = 0;
  e.enControl = null;
  e.pasoControl = null;
  e.reloj = null;
  e.reparto = null;
  e.preguntaEnTablero = false; // D-45: cada pregunta nace oculta en el tablero
  e.cara = { paso: 'EsperandoBoton', primero: null, puntosPrimero: null, ciclo, topes };
  e.intentos = [];
}

/** Una respuesta fallada: sube el contador y deja el id para que el tablero anime la X (D-39). */
function registrarFallo(e: EstadoSim, tipo: FalloVista['tipo'], equipo: Equipo) {
  e.fallos += 1;
  e.ultimoFallo = { id: e.fallos, tipo, equipo };
}

/** Respuestas que ni salieron ni se han mostrado todavía, en orden (FinRonda, D-38). */
function pendientes(e: EstadoSim): number[] {
  if (e.fase !== 'FinRonda') return [];
  return (preguntaActual(e)?.respuestas ?? [])
    .map((r) => r.numero)
    .filter((n) => !e.reveladas.includes(n) && !e.valeCero.includes(n));
}

function abrirRonda(e: EstadoSim) {
  e.ultimoFallo = null;
  e.ronda += 1;
  e.fase = 'CaraACara';
  const indice = e.ronda - 1;
  if (indice >= INDICE_REEMPLAZO) {
    e.fase = 'PreguntasAgotadas';
    e.pregunta = null;
    e.cara = null;
    return;
  }
  abrirCara(e, indice);
}

function ganaControl(e: EstadoSim, equipo: Equipo) {
  e.fase = 'Control';
  e.enControl = equipo;
  e.pasoControl = pasoInicial(e);
  e.cara = null;
  e.reloj = null;
  e.xs = 0;
  if (todasReveladas(e)) cerrarRonda(e, equipo);
}

/** En modo manual no existe "Ya repetí": el turno nace respondiendo (R-GEN-04, D-37). */
const pasoInicial = (e: EstadoSim): PasoControl => (e.modoManual ? 'Respondiendo' : 'EsperaYaRepeti');

/** El servidor reparte el banco al cerrar la ronda (R-BAN-02); las restantes las muestra el staff (R-BAN-03, D-38). */
function cerrarRonda(e: EstadoSim, beneficiario: Equipo) {
  e.fase = 'FinRonda';
  e.reloj = null;
  e.pasoControl = null;
  e.marcador[beneficiario] += e.banco;
  e.reparto = { beneficiario };
}

function ganaDesempate(e: EstadoSim, equipo: Equipo) {
  e.fase = 'Terminada';
  e.ganador = equipo;
  e.cara = null;
  e.reloj = null;
}

/**
 * Fallaron los dos. En la ronda entra la muerte súbita con la misma pregunta (R-CAC-13, D-46); en el desempate siguen
 * los ciclos, la 2.ª pregunta y el volado (R-DES-03).
 */
function fallanLosDos(e: EstadoSim, ahora: number) {
  const cara = e.cara!;
  if (e.fase !== 'Desempate') {
    e.cara = { ...cara, paso: 'MuerteSubita' };
    e.reloj = nuevoReloj(e, 'CaraACara', ahora, R5);
    return;
  }
  e.filaCara.A += 1;
  e.filaCara.B += 1;
  e.reloj = null;
  if (cara.ciclo < 3) {
    e.cara = { ...cara, paso: 'EsperandoBoton', primero: null, puntosPrimero: null, ciclo: cara.ciclo + 1 };
    e.intentos = [];
    return;
  }
  if (e.desempatePregunta === 1) {
    e.desempatePregunta = 2;
    abrirCara(e, INDICE_DESEMPATE + 1);
  } else {
    e.cara = { ...cara, paso: 'Sorteo', primero: null };
    e.intentos = [];
  }
}

/** R-CAC-14: tras los ciclos configurados sin acierto, la pareja rota y entra un reemplazo con botones nuevos (o PreguntasAgotadas). */
function cambiarPreguntaDeMuerteSubita(e: EstadoSim) {
  e.filaCara.A += 1;
  e.filaCara.B += 1;
  e.reloj = null;
  if (e.reemplazosUsados < 2) {
    e.reemplazosUsados += 1;
    abrirCara(e, INDICE_REEMPLAZO + e.reemplazosUsados - 1);
    return;
  }
  e.fase = 'PreguntasAgotadas';
  e.pregunta = null;
  e.cara = null;
  e.intentos = [];
}

// ---------- Permisos ----------

export function permitidos(e: EstadoSim): TipoComando[] {
  if (terminal(e)) return [];
  if (e.pausa) return ['Reanudar', 'TerminarPartida'];
  const lista: TipoComando[] = [];
  const reloj = e.reloj;
  const masTiempo = !!reloj && !reloj.masTiempo && reloj.vence !== null;
  switch (e.fase) {
    case 'Preparando':
      lista.push(e.empezada ? 'SiguienteRonda' : 'EmpezarPartida');
      break;
    case 'CaraACara':
    case 'Desempate': {
      const paso = e.cara?.paso;
      if (paso === 'EsperandoBoton') lista.push('MarcarPrimero', 'OtraVez');
      if (paso === 'RespondePrimero') lista.push('ResponderCara', 'OtraVez');
      if (paso === 'RespondeRival') {
        // Como el servidor (R-CAC-07): «Repetida» solo existe si ya hay algo revelado.
        lista.push('ResponderCara');
        if (e.reveladas.length > 0) lista.push('RepetidaCara');
      }
      if (paso === 'MuerteSubita' && e.cara?.cambioPendiente) lista.push('CambiarPreguntaMuerteSubita', 'SeguirMuerteSubita'); // R-CAC-15
      else if (paso === 'MuerteSubita') lista.push('ResponderCara'); // sin Otra vez ni Repetida: nada está revelado (R-CAC-13)
      if (!e.cara?.cambioPendiente && (paso === 'RespondePrimero' || paso === 'RespondeRival' || paso === 'MuerteSubita') && masTiempo) lista.push('DarMasTiempo');
      if (paso === 'Sorteo') lista.push('LanzarMoneda');
      break;
    }
    case 'Control':
      if (e.pasoControl === 'EsperaYaRepeti' && !e.modoManual) lista.push('YaRepeti');
      lista.push('Revelar', 'MarcarX', 'MarcarRepetida');
      if (masTiempo) lista.push('DarMasTiempo');
      break;
    case 'Robo':
      lista.push('ResponderRobo', 'RepetidaRobo');
      break;
    case 'FinRonda':
      lista.push('ConfirmarReparto', 'AjustarMarcador');
      // D-38: la siguiente ronda espera a que el staff muestre todo lo que faltó; sin faltantes, está habilitada.
      lista.push(...(pendientes(e).length ? (['RevelarRestante', 'RevelarRestantes'] as const) : (['SiguienteRonda'] as const)));
      break;
    case 'PreguntasAgotadas':
      lista.push('ElegirPregunta');
      break;
  }
  if (e.modoManual && !lista.includes('AsignarControl') && e.fase !== 'Preparando') lista.push('AsignarControl');
  if (e.modoManual && !lista.includes('AjustarMarcador') && e.fase !== 'Preparando') lista.push('AjustarMarcador');
  if (puedeDeshacer(e)) lista.push('Deshacer');
  if (enCara(e) && preguntaActual(e)) lista.push('AlternarPreguntaEnTablero');
  lista.push('Pausar', 'CambiarModoManual', 'TerminarPartida');
  return lista;
}

export function puedeDeshacer(e: EstadoSim): boolean {
  return !!e.anterior && !e.pausa && !terminal(e);
}

// ---------- Decidir ----------

const aceptado = (version: number): ResultadoComando => ({ aceptado: true, rechazo: null, version });

export function decidir(estado: EstadoSim, sobre: SobreComando, ahora: number): Decision {
  const rechazar = (codigo: 'EstadoInvalido' | 'TurnoObsoleto' | 'DatosInvalidos', mensaje: string): Decision => ({
    estado,
    resultado: { aceptado: false, rechazo: { codigo, mensaje }, version: estado.version },
  });
  const tipo = sobre.tipo;
  if (!SIN_TURNO.includes(tipo) && sobre.turnoId !== null && sobre.turnoId !== estado.turnoId) {
    return rechazar('TurnoObsoleto', 'El turno cambió');
  }
  // El audio no pasa por el motor (D-41): vale en cualquier momento de una partida viva.
  if (tipo !== 'AjustarAudio' && !permitidos(estado).includes(tipo)) return rechazar('EstadoInvalido', `${tipo} no aplica en ${estado.fase}`);
  if (tipo === 'RevelarRestante') {
    const { numero } = sobre.payload as PayloadsComando['RevelarRestante'];
    if (!pendientes(estado).includes(numero)) {
      return rechazar('DatosInvalidos', `La respuesta ${numero} no está por mostrar`);
    }
  }
  if (tipo === 'ConfirmarReparto') {
    const { equipo } = sobre.payload as PayloadsComando['ConfirmarReparto'];
    if (!equipo || equipo === estado.reparto?.beneficiario) return rechazar('EstadoInvalido', 'Solo se corrige a otro equipo');
  }

  let e: EstadoSim;
  let avisoDeshacer: string | undefined;
  if (tipo === 'Deshacer') {
    e = deshacer(estado, ahora);
    avisoDeshacer = `SE DESHIZO: ${(estado.ultimaAccion ?? 'LA ÚLTIMA ACCIÓN').toUpperCase()}`;
  } else {
    e = structuredClone({ ...estado, anterior: null });
    e.aviso = null;
    const error = aplicar(e, tipo, sobre.payload as PayloadsComando[TipoComando], ahora);
    if (error) return rechazar('DatosInvalidos', error);
    const conservaDeshacer = SIN_ACCION.includes(tipo) || tipo === 'SeguirMuerteSubita'; // R-CAC-15: seguir no es una acción propia
    e.anterior = conservaDeshacer ? estado.anterior : NO_DESHACIBLES.includes(tipo) ? null : estado;
  }
  e.anuncio =
    tipo === 'Deshacer' ? `${PREFIJO_DESHACER}: ${estado.ultimaAccion ?? 'la última acción'}` : tipo === 'OtraVez' ? '¡Otra vez!' : null;
  e.version = estado.version + 1;
  if (!SIN_TURNO_NUEVO.includes(tipo)) e.turnoId = estado.turnoId + 1;
  return { estado: e, resultado: aceptado(e.version), avisoDeshacer };
}

/** R-DSH-01 a 03 y D-10: vuelve al estado anterior; si tenía reloj, al subestado de aviso sin reloj. No se encadena. */
function deshacer(estado: EstadoSim, ahora: number): EstadoSim {
  const e: EstadoSim = structuredClone({ ...estado.anterior!, anterior: null });
  e.pausa = estado.pausa;
  e.modoManual = estado.modoManual;
  e.preguntaEnTablero = estado.preguntaEnTablero; // el ojo no se deshace (D-45)
  e.audio = estado.audio; // el sonido no es de la partida: no se deshace (D-41)
  e.fallos = estado.fallos; // el id de fallo no se reutiliza (D-39)
  e.ultimoFallo = estado.ultimoFallo;
  e.ultimaAccion = null;
  e.aviso = null;
  if (e.modoManual && e.pasoControl === 'EsperaYaRepeti') e.pasoControl = 'Respondiendo'; // R-GEN-04
  if (e.reloj) {
    if (e.reloj.tipo === 'Turno') {
      e.reloj = null;
      e.pasoControl = 'EsperaYaRepeti';
    } else {
      e.reloj = { ...e.reloj, vence: ahora, restante: null, vencido: true };
    }
  }
  return e;
}

/** `RelojVencido` del sistema: el staff recibe el aviso; nada se decide solo (R-CAC-03, R-CTL-04, R-ROB-02). */
export function vencerReloj(estado: EstadoSim, generacion: number): EstadoSim | null {
  const r = estado.reloj;
  if (!r || r.vencido || r.generacion !== generacion || estado.pausa) return null;
  const e: EstadoSim = structuredClone({ ...estado, anterior: null });
  e.reloj = { ...r, vencido: true };
  e.anuncio = null;
  const equipo =
    e.fase === 'Robo' ? rival(e.enControl!) : e.fase === 'Control' ? e.enControl : respondeEnCara(e);
  const quien = equipo ? (jugadorEnTurno(e, equipo) ?? e.equipos[equipo].nombre) : 'Nadie';
  e.aviso =
    e.fase === 'Robo'
      ? `${e.equipos[rival(e.enControl!)].nombre} no respondieron en 10 segundos`
      : `${quien} no respondió en 5 segundos`;
  e.version += 1;
  return e;
}

/** Pausa del sistema (se cayó el staff, R-PAU-04). Solo para demos. */
export function pausaDelSistema(estado: EstadoSim, ahora: number, tipo: TipoPausa = 'Sistema'): EstadoSim {
  const e: EstadoSim = structuredClone({ ...estado, anterior: estado.anterior });
  e.pausa = tipo;
  e.anuncio = null;
  congelarReloj(e, ahora);
  e.version += 1;
  return e;
}

/** Aplica el comando sobre `e` (ya clonado). Devuelve un mensaje si los datos no sirven. */
function aplicar(e: EstadoSim, tipo: TipoComando, payload: PayloadsComando[TipoComando], ahora: number): string | null {
  const nombre = (q: Equipo) => e.equipos[q].nombre;
  switch (tipo) {
    case 'EmpezarPartida':
      // Queda en Preparando con ronda 0: pantalla "Reglas" (D-28). SiguienteRonda abre la ronda 1.
      e.empezada = true;
      e.ultimaAccion = 'Empezó la partida';
      return null;
    case 'MarcarPrimero': {
      const { equipo } = payload as PayloadsComando['MarcarPrimero'];
      e.cara = { ...e.cara!, paso: 'RespondePrimero', primero: equipo, puntosPrimero: null };
      e.reloj = nuevoReloj(e, 'CaraACara', ahora, R5);
      e.ultimaAccion = `${nombre(equipo)} ganaron el botón`;
      return null;
    }
    case 'OtraVez':
      e.cara = { ...e.cara!, paso: 'EsperandoBoton', primero: null, puntosPrimero: null };
      e.intentos = [];
      e.reloj = null;
      e.ultimaAccion = 'Otra vez';
      return null;
    case 'ResponderCara': {
      const { numero } = payload as PayloadsComando['ResponderCara'];
      if (numero !== null && !respuesta(e, numero)) return 'Esa respuesta no existe';
      if (numero !== null && e.reveladas.includes(numero)) return 'Ya está revelada: usa Repetida';
      const cara = e.cara!;
      const quien = respondeEnCara(e)!;
      const puntos = numero === null ? null : revelar(e, numero, e.fase !== 'Desempate');
      e.intentos = [...e.intentos, { equipo: quien, jugador: jugadorEnTurno(e, quien) ?? nombre(quien), numero }];
      e.ultimaAccion = numero === null ? `${nombre(quien)}: no está` : `${nombre(quien)}: ${respuesta(e, numero)!.texto}`;
      if (numero === null) registrarFallo(e, 'CaraACara', quien);
      if (cara.paso === 'MuerteSubita') {
        // R-CAC-13: el primero en acertar se lleva el control; si falla, habla el otro equipo.
        if (numero !== null) {
          ganaControl(e, quien);
          return null;
        }
        if (e.ciclosMuerteSubita !== null) {
          if (e.intentos.length === 2 + 2 * e.ciclosMuerteSubita) cambiarPreguntaDeMuerteSubita(e);
          else e.reloj = nuevoReloj(e, 'CaraACara', ahora, R5);
        } else if (e.reemplazosUsados < 2 && e.intentos.length > 2 && (e.intentos.length - 2) % (2 * CICLOS_PARA_PREGUNTAR) === 0) {
          e.cara = { ...cara, cambioPendiente: true }; // R-CAC-15: sin reloj hasta que el staff decida
          e.reloj = null;
        } else {
          e.reloj = nuevoReloj(e, 'CaraACara', ahora, R5);
        }
        return null;
      }
      if (cara.paso === 'RespondePrimero') {
        if (numero === 1) {
          if (e.fase === 'Desempate') ganaDesempate(e, quien);
          else ganaControl(e, quien);
          return null;
        }
        e.cara = { ...cara, paso: 'RespondeRival', puntosPrimero: puntos };
        e.reloj = nuevoReloj(e, 'CaraACara', ahora, R5);
        return null;
      }
      const primero = cara.primero!;
      const pPrimero = cara.puntosPrimero;
      if (pPrimero === null && puntos === null) {
        fallanLosDos(e, ahora);
        return null;
      }
      const ganador = (puntos ?? -1) > (pPrimero ?? -1) ? quien : primero;
      if (e.fase === 'Desempate') ganaDesempate(e, ganador);
      else ganaControl(e, ganador);
      return null;
    }
    case 'CambiarPreguntaMuerteSubita':
      cambiarPreguntaDeMuerteSubita(e);
      e.ultimaAccion = 'Cambió la pregunta de la muerte súbita';
      return null;
    case 'SeguirMuerteSubita':
      e.cara = { ...e.cara!, cambioPendiente: false };
      e.reloj = nuevoReloj(e, 'CaraACara', ahora, R5);
      return null;
    case 'RepetidaCara':
      e.reloj = nuevoReloj(e, 'CaraACara', ahora, R5);
      e.ultimaAccion = 'Repetida: responde otra vez';
      return null;
    case 'AsignarControl': {
      const { equipo } = payload as PayloadsComando['AsignarControl'];
      ganaControl(e, equipo);
      e.ultimaAccion = `Control a ${nombre(equipo)}`;
      return null;
    }
    case 'ElegirPregunta': {
      const { preguntaId } = payload as PayloadsComando['ElegirPregunta'];
      const indice = e.preguntas.findIndex((q) => q.id === preguntaId);
      if (indice < 0) return 'No existe esa pregunta';
      e.fase = 'CaraACara';
      abrirCara(e, indice);
      return null;
    }
    case 'LanzarMoneda': {
      const equipo: Equipo = Math.floor(ahora / 7) % 2 === 0 ? 'A' : 'B';
      ganaDesempate(e, equipo);
      e.ultimaAccion = `Volado: ganan ${nombre(equipo)}`;
      return null;
    }
    case 'YaRepeti':
      e.pasoControl = 'Respondiendo';
      e.reloj = nuevoReloj(e, 'Turno', ahora, R5);
      e.ultimaAccion = 'Ya repitió: corren 5 s';
      return null;
    case 'Revelar': {
      const { numero } = payload as PayloadsComando['Revelar'];
      const r = respuesta(e, numero);
      if (!r) return 'Esa respuesta no existe';
      if (e.reveladas.includes(numero)) return 'Ya está revelada';
      revelar(e, numero);
      const equipo = e.enControl!;
      e.turno[equipo] += 1;
      e.pasoControl = pasoInicial(e);
      e.reloj = null;
      e.ultimaAccion = `Reveló ${r.texto} +${r.puntos * mult(e)}`;
      if (todasReveladas(e)) cerrarRonda(e, equipo);
      return null;
    }
    case 'MarcarX': {
      const equipo = e.enControl!;
      e.xs += 1;
      e.turno[equipo] += 1;
      e.ultimaAccion = `X a ${nombre(equipo)}`;
      registrarFallo(e, 'Turno', equipo);
      if (e.xs >= 3) {
        e.fase = 'Robo';
        e.pasoControl = null;
        e.reloj = nuevoReloj(e, 'Robo', ahora, R10);
      } else {
        e.pasoControl = pasoInicial(e);
        e.reloj = null;
      }
      return null;
    }
    case 'MarcarRepetida':
      if (e.pasoControl === 'Respondiendo') e.reloj = nuevoReloj(e, 'Turno', ahora, R5);
      e.ultimaAccion = 'Repetida: responde otra vez';
      return null;
    case 'DarMasTiempo': {
      const reloj = e.reloj!;
      reloj.vence = Math.max(reloj.vence ?? ahora, ahora) + MAS_TIEMPO;
      reloj.vencido = false;
      reloj.masTiempo = true;
      reloj.generacion = e.version + 1;
      e.ultimaAccion = 'Más tiempo (+5 s)';
      return null;
    }
    case 'ResponderRobo': {
      const { numero } = payload as PayloadsComando['ResponderRobo'];
      if (numero !== null && !respuesta(e, numero)) return 'Esa respuesta no existe';
      if (numero !== null && e.reveladas.includes(numero)) return 'Ya está revelada: usa Repetida';
      const ladron = rival(e.enControl!);
      if (numero !== null) {
        revelar(e, numero);
        e.ultimaAccion = `Robo acertado: ${respuesta(e, numero)!.texto}`;
        cerrarRonda(e, ladron);
      } else {
        e.ultimaAccion = 'Robo fallado';
        registrarFallo(e, 'Robo', ladron);
        cerrarRonda(e, e.enControl!);
      }
      return null;
    }
    case 'RepetidaRobo':
      e.ultimaAccion = 'Repetida en el robo';
      return null;
    case 'ConfirmarReparto': {
      // Corrección del reparto automático (R-BAN-02, D-36): el banco pasa del beneficiario al otro equipo.
      const { equipo } = payload as PayloadsComando['ConfirmarReparto'];
      const de = e.reparto!.beneficiario;
      e.marcador[de] = Math.max(0, e.marcador[de] - e.banco);
      e.marcador[equipo] += e.banco;
      e.reparto = { beneficiario: equipo };
      e.ultimaAccion = `${e.banco} a ${nombre(equipo)}`;
      return null;
    }
    case 'RevelarRestante': {
      const { numero } = payload as PayloadsComando['RevelarRestante'];
      e.valeCero.push(numero);
      return null;
    }
    case 'RevelarRestantes':
      e.valeCero.push(...pendientes(e));
      return null;
    case 'AjustarMarcador': {
      const { equipo, puntos, motivo } = payload as PayloadsComando['AjustarMarcador'];
      if (!motivo?.trim() || !Number.isFinite(puntos) || puntos === 0) return 'Faltan puntos o motivo';
      e.marcador[equipo] = Math.max(0, e.marcador[equipo] + puntos);
      e.ultimaAccion = `Ajuste ${puntos > 0 ? '+' : ''}${puntos} a ${nombre(equipo)}`;
      return null;
    }
    case 'SiguienteRonda':
      if (e.ronda < e.multiplicadores.length) {
        abrirRonda(e);
      } else if (e.marcador.A === e.marcador.B) {
        e.fase = 'Desempate';
        e.ultimoFallo = null;
        e.desempatePregunta = 1;
        abrirCara(e, INDICE_DESEMPATE);
      } else {
        e.fase = 'Terminada';
        e.ganador = e.marcador.A > e.marcador.B ? 'A' : 'B';
      }
      e.ultimaAccion = null;
      return null;
    case 'Pausar':
      e.pausa = 'Operativa';
      congelarReloj(e, ahora);
      return null;
    case 'Reanudar':
      e.pausa = null;
      reanudarReloj(e, ahora);
      return null;
    case 'Deshacer':
    case 'RelojVencido':
      return null;
    case 'TerminarPartida':
      e.fase = 'Abandonada';
      e.reloj = null;
      e.pausa = null;
      return null;
    case 'AjustarAudio': {
      const a = payload as PayloadsComando['AjustarAudio'];
      const vm = a.volumenMusica ?? 100;
      if (a.volumen < 0 || a.volumen > 100 || vm < 0 || vm > 100) return 'El volumen va de 0 a 100';
      e.audio = { volumen: a.volumen, silenciado: a.silenciado, musica: a.musica, efectos: a.efectos ?? true, volumenMusica: vm };
      return null;
    }
    case 'AlternarPreguntaEnTablero':
      if (!enCara(e) || preguntaActual(e) === null) return 'La pregunta solo se muestra en el cara a cara o el desempate';
      e.preguntaEnTablero = !e.preguntaEnTablero;
      return null;
    case 'CambiarModoManual': {
      const { activo } = payload as PayloadsComando['CambiarModoManual'];
      e.modoManual = activo;
      if (activo) {
        e.reloj = null;
        if (e.pasoControl === 'EsperaYaRepeti') e.pasoControl = 'Respondiendo'; // D-37
      }
      e.ultimaAccion = activo ? 'Modo manual activado' : 'Modo manual desactivado';
      return null;
    }
  }
}

function congelarReloj(e: EstadoSim, ahora: number) {
  const r = e.reloj;
  if (r && r.vence !== null && !r.vencido) {
    r.restante = Math.max(0, r.vence - ahora);
    r.vence = null;
  }
}

/** R-PAU-02 y D-03: el turno vuelve a esperar "Ya repetí"; el robo sigue con mínimo 5 s; el cara a cara, 5 s completos. */
function reanudarReloj(e: EstadoSim, ahora: number) {
  const r = e.reloj;
  if (!r || r.vencido) return;
  if (r.tipo === 'Turno') {
    e.reloj = null;
    e.pasoControl = 'EsperaYaRepeti';
  } else if (r.tipo === 'Robo') {
    r.vence = ahora + Math.max(r.restante ?? 0, R5);
    r.restante = null;
  } else {
    r.vence = ahora + R5;
    r.restante = null;
  }
}

// ---------- Proyección a vistas (lo que haría IProyector) ----------

function equipoVista(e: EstadoSim, q: Equipo): EquipoVista {
  return {
    nombre: e.equipos[q].nombre,
    puntos: e.marcador[q],
    enControl: e.enControl === q && (e.fase === 'Control' || e.fase === 'Robo' || e.fase === 'FinRonda'),
    jugadorEnTurno: jugadorEnTurno(e, q),
    avatar: e.equipos[q].avatar,
    color: e.equipos[q].color,
  };
}

function relojVista(e: EstadoSim): RelojVista | null {
  const r = e.reloj;
  if (!r) return null;
  return {
    tipo: r.tipo,
    venceEpochMs: r.vence,
    restanteMs: r.vence === null ? (r.restante ?? 0) : r.vencido ? 0 : null,
    masTiempoUsado: r.masTiempo,
  };
}

export function vistaComun(e: EstadoSim, ahora = Date.now()): VistaComun {
  const total = e.multiplicadores.length;
  return {
    partidaId: e.partidaId,
    fase: e.fase,
    ronda:
      e.ronda > 0
        ? { numero: Math.min(e.ronda, total), total, multiplicador: mult(e) }
        : e.empezada
          ? { numero: 0, total, multiplicador: 1 }
          : null,
    a: equipoVista(e, 'A'),
    b: equipoVista(e, 'B'),
    banco: e.banco,
    xs: e.xs,
    reloj: relojVista(e),
    pausa: e.pausa,
    ganador: e.ganador,
    primeroEnCara: enCara(e) ? (e.cara?.primero ?? null) : null,
    turnoId: e.turnoId,
    ciclo: enCara(e) && e.cara ? e.cara.ciclo : null,
    modoManual: e.modoManual,
    preguntaDesempate: e.fase === 'Desempate' ? e.desempatePregunta : null,
    ahoraEpochMs: ahora,
    intentos: enCara(e) ? intentosVista(e) : [],
    muerteSubita:
      e.fase === 'CaraACara' && e.cara?.paso === 'MuerteSubita'
        ? { habla: respondeEnCara(e)!, ciclo: 1 + Math.floor((e.intentos.length - 2) / 2), deCiclos: e.ciclosMuerteSubita }
        : null,
    musica: e.musica,
  };
}

/** Solo se dice qué respondieron si esa respuesta está revelada (ADR 0009). */
function intentosVista(e: EstadoSim): IntentoVista[] {
  return e.intentos.map((i) => {
    const r = i.numero !== null && e.reveladas.includes(i.numero) ? respuesta(e, i.numero) : null;
    return {
      equipo: i.equipo,
      jugador: i.jugador,
      noEsta: i.numero === null,
      numero: r ? r.numero : null,
      texto: r ? r.texto : null,
      puntos: r ? r.puntos * (e.fase === 'Desempate' ? 1 : mult(e)) : null,
    };
  });
}

function casillas(e: EstadoSim, ocultar: boolean): CasillaVista[] {
  return (preguntaActual(e)?.respuestas ?? []).map((r) => {
    // Las restantes que el staff mostró (R-BAN-03, D-38) no cuentan como reveladas: el tablero las recibe con texto y 0 puntos.
    const cero = e.valeCero.includes(r.numero);
    const revelada = e.reveladas.includes(r.numero);
    const visible = revelada || cero || !ocultar;
    return {
      numero: r.numero,
      revelada,
      texto: visible ? r.texto : null,
      puntos: visible ? (cero && ocultar ? 0 : r.puntos) : null,
    };
  });
}

function preguntaVista(e: EstadoSim, paraTablero: boolean) {
  const q = preguntaActual(e);
  if (!q) return null;
  // D-45: en el cara a cara y el desempate el tablero la muestra solo si el staff tocó el ojo.
  if (paraTablero && enCara(e) && !e.preguntaEnTablero) return null;
  return { categoria: q.categoria, texto: q.texto };
}

const PREFIJO_DESHACER = 'Se deshizo';

/** Igual que `Proyector.AvisoTablero` del servidor. */
function avisoTablero(e: EstadoSim): string | null {
  if (e.anuncio) return e.anuncio.startsWith(PREFIJO_DESHACER) ? 'Se deshizo la última acción' : e.anuncio;
  if (e.pausa) return e.pausa === 'Sistema' ? 'Pausa: esperando al árbitro' : e.pausa === 'Recuperada' ? 'Pausa: en un momento seguimos' : 'Pausa';
  switch (e.fase) {
    case 'Robo':
      return '¡Robo!';
    case 'Control':
      return e.enControl ? `Responde: ${jugadorEnTurno(e, e.enControl) ?? e.equipos[e.enControl].nombre}` : null;
    case 'Desempate':
      return e.cara?.paso === 'Sorteo' ? '¡Volado!' : null;
    case 'PreguntasAgotadas':
      return 'Un momento…';
    case 'Terminada':
      return e.ganador ? `¡Ganan ${e.equipos[e.ganador].nombre}!` : null;
    case 'Abandonada':
      return 'Partida terminada';
    default:
      return null;
  }
}

export function vistaTablero(e: EstadoSim): VistaTablero {
  return {
    comun: vistaComun(e),
    pregunta: preguntaVista(e, true),
    casillas: casillas(e, true),
    aviso: avisoTablero(e),
    fallo: e.ultimoFallo,
    audio: e.audio,
  };
}

export function vistaStaff(e: EstadoSim): VistaStaff {
  return {
    comun: vistaComun(e),
    pregunta: preguntaVista(e, false),
    casillas: casillas(e, false),
    comandosPermitidos: permitidos(e),
    puedeDeshacer: puedeDeshacer(e),
    ultimaAccion: e.ultimaAccion,
    aviso: e.reloj?.vencido ? e.aviso : null,
    preguntasLibres: e.fase === 'PreguntasAgotadas' ? preguntasLibres(e) : [],
    beneficiario: e.fase === 'FinRonda' ? (e.reparto?.beneficiario ?? null) : null,
    restantesPorMostrar: pendientes(e),
    audio: e.audio ?? AUDIO_INICIAL,
    preguntaEnTablero: !!preguntaVista(e, true),
    tablero: { conectado: true, sonidoActivo: false },
    cambioPreguntaPendiente: !!e.cara?.cambioPendiente,
  };
}

function preguntasLibres(e: EstadoSim): PreguntaLibreVista[] {
  return e.preguntas
    .filter((_, i) => i >= e.multiplicadores.length && i !== e.pregunta)
    .map((q) => ({ id: q.id, categoria: q.categoria, texto: q.texto }));
}

export function vistaPresentador(e: EstadoSim): VistaPresentador {
  const [guion, siguiente] = guionDe(e);
  return { comun: vistaComun(e), pregunta: preguntaVista(e, false), casillas: casillas(e, false), guion, siguiente };
}

function guionDe(e: EstadoSim): [string, string | null] {
  const n = (q: Equipo) => e.equipos[q].nombre;
  const q = preguntaActual(e);
  if (e.pausa) return ['Los relojes están detenidos. Platica con el público mientras el árbitro reanuda.', null];
  switch (e.fase) {
    case 'Preparando':
      if (e.empezada)
        return [
          'Las reglas: el capitán que gane el botón responde primero. Con 3 errores el otro equipo puede robar. ¡Las últimas rondas valen doble y triple!',
          'Cuando el árbitro toque SIGUIENTE empieza la ronda 1.',
        ];
      return [
        `¡Bienvenidos! Hoy juegan ${n('A')} contra ${n('B')}. ¡Capitanes al frente!`,
        'Cuando el árbitro toque EMPEZAR, explica las reglas.',
      ];
    case 'CaraACara':
    case 'Desempate': {
      const cara = e.cara!;
      const previo = e.fase === 'Desempate' ? '¡Empate! Pregunta nueva, un representante por equipo. ' : '';
      if (cara.paso === 'EsperandoBoton')
        return [
          `${previo}Escuchen bien: “${q?.texto ?? ''}”. ¡Al botón!`,
          'Léela cuando los capitanes estén listos. Al ganar el botón, se muestra en el tablero.',
        ];
      if (cara.paso === 'Sorteo') return ['¡Seguimos empatados! Lo decide un volado.', 'El árbitro lanza la moneda.'];
      const quien = respondeEnCara(e)!;
      const jugadorQ = jugadorEnTurno(e, quien) ?? n(quien);
      if (cara.paso === 'MuerteSubita')
        return [
          e.intentos.length <= 2
            ? `¡Muerte súbita! Nadie le atinó. El que acierte primero se queda con el control. ${n(quien)}: ${jugadorQ}, ¡sigues tú!`
            : `No está. ${n(quien)}: ${jugadorQ}, ¡te toca!`,
          'Repite la respuesta para que el árbitro la marque.',
        ];
      if (cara.paso === 'RespondePrimero')
        return [`¡${n(quien)} ganaron el botón! ${jugadorQ}, ¿qué respondes?`, `Si no está la #1, contesta ${n(rival(quien))}.`];
      return [`${jugadorQ}, ¿puedes superarlo?`, 'Gana el control la respuesta de más puntos.'];
    }
    case 'Control': {
      const equipo = e.enControl!;
      const j = jugadorEnTurno(e, equipo) ?? n(equipo);
      if (e.xs === 2)
        return [`¡Dos errores! ${j}, piénsalo bien. ${n(rival(equipo))}, prepárense para robar.`, null];
      if (e.pasoControl === 'Respondiendo')
        return ['Espera en silencio. Si contesta, dile al árbitro cuál respuesta es.', null];
      const faltan = (q?.respuestas.length ?? 0) - e.reveladas.length;
      if (e.modoManual)
        return [`${j}, repite la pregunta y responde. Quedan ${faltan} respuestas.`, 'Escucha la respuesta; el árbitro la marca.'];
      return [`${j}, repite la pregunta y responde. Quedan ${faltan} respuestas.`, 'El árbitro toca “Ya repitió” y corren 5 s.'];
    }
    case 'Robo': {
      const ladron = rival(e.enControl!);
      return [
        `¡Robo! ${n(ladron)}, pónganse de acuerdo: una sola respuesta.`,
        `Si aciertan, se llevan ${e.banco} más su respuesta.`,
      ];
    }
    case 'FinRonda': {
      const destino = e.reparto!.beneficiario;
      return [`¡${n(destino)} se llevan ${e.banco} puntos!`, e.ronda < e.multiplicadores.length ? 'Sigue la próxima ronda.' : 'Viene el resultado final.'];
    }
    case 'PreguntasAgotadas':
      return ['Un momento: elegimos otra pregunta.', null];
    case 'Terminada': {
      const g = e.ganador!;
      return [
        `¡Y los ganadores son ${n(g)} con ${e.marcador[g]} puntos! Un aplauso también para ${n(rival(g))}.`,
        'El árbitro decide si sigue otra partida.',
      ];
    }
    case 'Abandonada':
      return ['La partida terminó. ¡Gracias por jugar!', null];
  }
}
