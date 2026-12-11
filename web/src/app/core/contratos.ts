// Espejo a mano de los records C# (src/Domain/Vistas.cs, Comandos.cs, Estado.cs, Modelo.cs, Motor.cs).
// Contrato: docs/06-contratos.md. JSON en camelCase; los enums viajan como texto.
// Si cambias algo aquí, cambia también el lado C# (una prueba compara ambos lados).

// ---------- Enums (uniones de texto) ----------

export type Equipo = 'A' | 'B';

export type Rol = 'Tablero' | 'Staff' | 'Presentador' | 'Sistema';

/** Roles que tienen pantalla (los que llaman `Unirse`). */
export type RolPantalla = Exclude<Rol, 'Sistema'>;

export type Fase =
  | 'Preparando'
  | 'CaraACara'
  | 'Control'
  | 'Robo'
  | 'FinRonda'
  | 'Desempate'
  | 'PreguntasAgotadas'
  | 'Terminada'
  | 'Abandonada';

export type PasoCara = 'EsperandoBoton' | 'RespondePrimero' | 'RespondeRival' | 'MuerteSubita' | 'Sorteo';

export type PasoControl = 'EsperaYaRepeti' | 'Respondiendo';

export type TipoPausa = 'Operativa' | 'Sistema' | 'Recuperada';

export type TipoReloj = 'CaraACara' | 'Turno' | 'Robo';

export type CodigoRechazo =
  | 'NoPermitido'
  | 'EstadoInvalido'
  | 'TurnoObsoleto'
  | 'DatosInvalidos'
  | 'PreguntasInsuficientes';

/** Cómo se decidió el ganador (Eventos.cs). */
export type FormaDeGanar = 'Puntos' | 'Desempate' | 'Moneda';

/** De dónde salió una pregunta nueva a mitad de ronda o desempate (Eventos.cs). */
export type OrigenPregunta = 'Reemplazo' | 'Desempate' | 'Elegida';

/** Qué fue lo que falló (Estado.cs, D-39). */
export type TipoFallo = 'CaraACara' | 'Turno' | 'Robo';

export const FASES_TERMINALES: readonly Fase[] = ['Terminada', 'Abandonada'];

// ---------- Vistas (Vistas.cs) ----------

/** En el tablero, `texto` y `puntos` son null si no está revelada. */
export interface CasillaVista {
  numero: number;
  revelada: boolean;
  texto: string | null;
  puntos: number | null;
}

export interface EquipoVista {
  nombre: string;
  puntos: number;
  enControl: boolean;
  jugadorEnTurno: string | null;
  /** D-48: id del avatar que eligió el equipo (ver `core/apariencia.ts`). */
  avatar: string;
  /** D-48: id del color de su avatar. */
  color: string;
}

/**
 * `venceEpochMs` es la fecha límite del servidor (ms UTC). En pausa es null y `restanteMs` dice lo que quedaba
 * (null en la pausa recuperada). Con un aviso de tiempo pendiente, `restanteMs: 0` (se muestra 0:00).
 */
export interface RelojVista {
  tipo: TipoReloj;
  venceEpochMs: number | null;
  restanteMs: number | null;
  masTiempoUsado: boolean;
}

export interface RondaVista {
  numero: number;
  total: number;
  multiplicador: number;
}

export interface PreguntaVista {
  categoria: string;
  texto: string;
}

/**
 * Un intento del cara a cara o del desempate en la pregunta actual.
 * `numero`, `texto` y `puntos` solo vienen si esa respuesta está revelada (si no, null; ADR 0009).
 */
export interface IntentoVista {
  equipo: Equipo;
  jugador: string;
  noEsta: boolean;
  numero: number | null;
  texto: string | null;
  puntos: number | null;
}

/** Pregunta libre que el staff puede elegir en PreguntasAgotadas (R-PRG-03). */
export interface PreguntaLibreVista {
  id: string;
  categoria: string;
  texto: string;
}

export interface VistaComun {
  partidaId: string;
  fase: Fase;
  /** null antes de EMPEZAR; `numero: 0` = pantalla "Reglas" (fase Preparando ya empezada, D-28). */
  ronda: RondaVista | null;
  a: EquipoVista;
  b: EquipoVista;
  banco: number;
  xs: number;
  reloj: RelojVista | null;
  pausa: TipoPausa | null;
  ganador: Equipo | null;
  primeroEnCara: Equipo | null;
  turnoId: number;
  /** Ciclo del cara a cara del desempate (1 a 3, R-DES-03); en la ronda siempre 1: ya no hay ciclos (D-46). null fuera del cara a cara. */
  ciclo: number | null;
  modoManual: boolean;
  /** Pregunta del desempate (1 o 2, R-DES-03); null fuera del desempate. */
  preguntaDesempate: number | null;
  /** Hora del servidor al proyectar la vista (ms UTC): sirve para compensar el desfase del reloj del dispositivo. */
  ahoraEpochMs: number;
  /** Intentos del cara a cara / desempate en la pregunta actual, en orden. */
  intentos: IntentoVista[];
  /** Muerte súbita de la ronda (R-CAC-13, D-46); null en cualquier otro momento. */
  muerteSubita: MuerteSubitaVista | null;
  /** Id de la canción de la partida (D-49). Siempre viene resuelto: la de por defecto si no se eligió otra. */
  musica: string;
}

/**
 * Si fallan los dos en el cara a cara de la ronda, alternan una respuesta cada uno hasta que alguien acierte.
 * `habla` es el equipo al que le toca; `ciclo` cuenta las rondas de respuestas (una de cada equipo); `deCiclos` es el
 * límite configurado antes de cambiar la pregunta (R-CAC-14), null si la partida nunca cambia de pregunta.
 */
export interface MuerteSubitaVista {
  habla: Equipo;
  ciclo: number;
  deCiclos: number | null;
}

/**
 * Último fallo de la partida (D-39): X de turno, "No está" en el cara a cara o robo fallado.
 * `id` solo crece (también tras Deshacer): la pantalla anima la X de un id que no ha visto y no repite al reconectar.
 * `equipo` es el que falló. Se limpia (null) al abrir una ronda.
 */
export interface FalloVista {
  id: number;
  tipo: TipoFallo;
  equipo: Equipo;
}

/**
 * En FinRonda, las casillas que faltaron llegan con `revelada: false`, `texto` y `puntos: 0` solo cuando el staff
 * las mostró (RevelarRestante); mientras tanto siguen sin texto (D-38).
 */
/** Sonido del tablero que fijó el staff (D-41, D-51). Volúmenes de 0 a 100. No es parte de la partida: no hay eventos ni log. */
export interface AudioVista {
  /** Volumen de los efectos (aciertos, X, aplausos). */
  volumen: number;
  silenciado: boolean;
  musica: boolean;
  /** Efectos de sonido (aciertos, X, aplausos); el silencio general los apaga junto con la música. */
  efectos: boolean;
  /** Volumen de la música de fondo, aparte del de los efectos (D-51). 100 = su volumen base. Un servidor viejo no lo manda: se toma 100. */
  volumenMusica?: number;
}

/** Lo que el staff ve del proyector (D-51): si hay un tablero conectado y si ya activó el sonido (el navegador exige un clic). */
export interface TableroVista {
  conectado: boolean;
  sonidoActivo: boolean;
}

export interface VistaTablero {
  comun: VistaComun;
  /** En el cara a cara y el desempate solo viene si el staff la mostró con el ojo (D-45); en las rondas, siempre. */
  pregunta: PreguntaVista | null;
  casillas: CasillaVista[];
  aviso: string | null;
  fallo: FalloVista | null;
  /** null si el staff nunca lo tocó: el tablero usa sus preferencias locales (D-41). */
  audio: AudioVista | null;
}

export interface VistaStaff {
  comun: VistaComun;
  pregunta: PreguntaVista | null;
  casillas: CasillaVista[];
  comandosPermitidos: TipoComando[];
  puedeDeshacer: boolean;
  ultimaAccion: string | null;
  aviso: string | null;
  /** Solo en PreguntasAgotadas; vacío en las demás fases. */
  preguntasLibres: PreguntaLibreVista[];
  /** Solo en FinRonda: a quién repartió el servidor el banco (R-BAN-02). */
  beneficiario: Equipo | null;
  /** Solo en FinRonda: números de las respuestas que faltaron y el tablero aún no muestra (D-38); vacío en las demás fases. */
  restantesPorMostrar: number[];
  /** Sonido del tablero: lo último que mandó el staff, o los valores de arranque (D-41). */
  audio: AudioVista;
  /** Si el tablero muestra ahora la pregunta; en el cara a cara y el desempate lo cambia el ojo (D-45). */
  preguntaEnTablero: boolean;
  /** Si el tablero está conectado y con el sonido activado (D-51); solo informa, no pausa nada. */
  tablero: TableroVista;
  /** R-CAC-15, D-52: pasaron 3 ciclos de muerte súbita sin acierto y el staff debe decidir si cambia la pregunta. */
  cambioPreguntaPendiente: boolean;
}

export interface VistaPresentador {
  comun: VistaComun;
  pregunta: PreguntaVista | null;
  casillas: CasillaVista[];
  guion: string;
  siguiente: string | null;
}

export interface VistasPorRol {
  Tablero: VistaTablero;
  Staff: VistaStaff;
  Presentador: VistaPresentador;
}

/**
 * Evento `Vista` del hub. `seq` es propio de cada rol y crece de uno en uno.
 * `epoca` (Guid) cambia cada vez que el servidor reinicia: con otra época, el contador de `seq` empieza de nuevo.
 */
export interface SobreVista<R extends RolPantalla = RolPantalla> {
  tipo: R;
  epoca: string;
  seq: number;
  payload: VistasPorRol[R];
}

/** Evento `Aviso` del hub (dura 3 s en pantalla, R-DSH-04). */
export interface AvisoServidor {
  tipo: 'Deshacer' | 'Rechazado';
  texto: string;
}

// ---------- Comandos (Comandos.cs) ----------

export interface PayloadsComando {
  EmpezarPartida: Record<string, never>;
  SiguienteRonda: Record<string, never>;
  TerminarPartida: Record<string, never>;
  CambiarModoManual: { activo: boolean };
  /** El ojo de la pregunta: muestra u oculta en el tablero la pregunta del cara a cara y el desempate (D-45). */
  AlternarPreguntaEnTablero: Record<string, never>;
  MarcarPrimero: { equipo: Equipo };
  OtraVez: Record<string, never>;
  ResponderCara: { numero: number | null };
  RepetidaCara: Record<string, never>;
  /** "Sí, cambiar pregunta" en el aviso de la muerte súbita: entra un reemplazo (R-CAC-15, D-52). */
  CambiarPreguntaMuerteSubita: Record<string, never>;
  /** "Seguir con esta": misma pregunta; vuelve a preguntar 3 ciclos después (R-CAC-15, D-52). */
  SeguirMuerteSubita: Record<string, never>;
  AsignarControl: { equipo: Equipo };
  ElegirPregunta: { preguntaId: string };
  LanzarMoneda: Record<string, never>;
  YaRepeti: Record<string, never>;
  Revelar: { numero: number };
  MarcarX: Record<string, never>;
  MarcarRepetida: Record<string, never>;
  DarMasTiempo: Record<string, never>;
  ResponderRobo: { numero: number | null };
  RepetidaRobo: Record<string, never>;
  /** Corrección del reparto automático: el banco pasa a este equipo (R-BAN-02, D-36). */
  ConfirmarReparto: { equipo: Equipo };
  /** Muestra en el tablero una respuesta que faltó, con 0 puntos (R-BAN-03, D-38). Solo en FinRonda. */
  RevelarRestante: { numero: number };
  /** Muestra de una vez todas las que faltaron (R-BAN-03, D-38). */
  RevelarRestantes: Record<string, never>;
  AjustarMarcador: { equipo: Equipo; puntos: number; motivo: string };
  /** Sonido del tablero desde el celular del staff (D-41). No pasa por el motor ni se guarda en el log; no lleva turnoId. */
  AjustarAudio: { volumen: number; silenciado: boolean; musica: boolean; efectos: boolean; volumenMusica: number };
  Pausar: Record<string, never>;
  Reanudar: Record<string, never>;
  Deshacer: Record<string, never>;
  RelojVencido: { timerId: string; generacion: number };
}

export type TipoComando = keyof PayloadsComando;

/** Sobre concreto `{ tipo, payload }` (SignalR no manda el discriminador polimórfico). */
export interface SobreComando<T extends TipoComando = TipoComando> {
  tipo: T;
  /** uuid generado por la pantalla; se reintenta con el mismo. */
  commandId: string;
  /**
   * El de la última vista (sube varias veces por comando: manda siempre el más reciente).
   * Obligatorio salvo en Pausar, Reanudar, TerminarPartida, CambiarModoManual y AjustarAudio (D-35, D-41); sin él: DatosInvalidos.
   */
  turnoId: number | null;
  payload: PayloadsComando[T];
}

export interface Rechazo {
  codigo: CodigoRechazo;
  mensaje: string;
}

export interface ResultadoComando {
  aceptado: boolean;
  rechazo: Rechazo | null;
  version: number;
}

// ---------- REST ----------

export interface EquipoNuevo {
  nombre: string;
  integrantes: string[];
  /** D-48: sin el campo el servidor asigna uno por defecto distinto al del rival. No se puede repetir el del otro equipo. */
  avatar?: string;
  /** D-48: igual que `avatar`. */
  color?: string;
}

export interface PartidaNueva {
  equipoA: EquipoNuevo;
  equipoB: EquipoNuevo;
  multiplicadores?: number[];
  /** D-43: baraja la copia de preguntas de la partida al crearla. Sin el campo el servidor usa true. */
  ordenAleatorio?: boolean;
  /** D-44: la partida nace sin relojes. Sin el campo el servidor usa true; con false nace con relojes. */
  modoManual?: boolean;
  /** R-CAC-14, D-47: ciclos de muerte súbita (1 a 10) antes de cambiar la pregunta por un reemplazo. Sin el campo: nunca. */
  ciclosMuerteSubita?: number;
  /** D-49: id de la canción (GET /api/musica). Debe estar descargada; sin el campo el servidor usa la de por defecto. */
  musica?: string;
}

/** Una pista del catálogo de música (`GET /api/musica`, D-49). */
export interface PistaMusica {
  id: string;
  titulo: string;
  autor: string;
  licencia: string;
  urlLicencia: string;
  requiereAtribucion: boolean;
  atribucion: string;
  tematica: string;
  duracionSegundos: number;
  /** Página de la obra en su sitio de origen. */
  fuente: string;
  /** Enlace directo al archivo original: sirve para la vista previa sin descargar. */
  url: string;
  bytes: number;
  vozNoVerificada: boolean;
  descripcion: string;
  porDefecto: boolean;
  descargada: boolean;
}

export interface PartidaCreada {
  partidaId: string;
}

export const rival = (equipo: Equipo): Equipo => (equipo === 'A' ? 'B' : 'A');
