// Prueba de esquema: el JSON "golden" lo genera el lado C# (src/Domain) con los records reales.
// Si alguien cambia un record sin tocar contratos.ts (o al revés), esta prueba falla.
import golden from './contratos.golden.json';
import {
  AudioVista,
  CasillaVista,
  CodigoRechazo,
  Equipo,
  EquipoVista,
  Fase,
  FalloVista,
  IntentoVista,
  MuerteSubitaVista,
  TableroVista,
  PayloadsComando,
  PreguntaLibreVista,
  PreguntaVista,
  RelojVista,
  RondaVista,
  SobreComando,
  TipoComando,
  TipoFallo,
  TipoPausa,
  TipoReloj,
  VistaComun,
  VistaPresentador,
  VistaStaff,
  VistaTablero,
} from './contratos';

// Claves de cada interfaz. `satisfies Record<keyof X, true>` obliga a que estén todas y ninguna de más.
const COMUN = {
  partidaId: true, fase: true, ronda: true, a: true, b: true, banco: true, xs: true, reloj: true, pausa: true,
  ganador: true, primeroEnCara: true, turnoId: true, ciclo: true, modoManual: true, preguntaDesempate: true,
  ahoraEpochMs: true, intentos: true, muerteSubita: true, musica: true,
} satisfies Record<keyof VistaComun, true>;
const EQUIPO = { nombre: true, puntos: true, enControl: true, jugadorEnTurno: true, avatar: true, color: true } satisfies Record<keyof EquipoVista, true>;
const RELOJ = { tipo: true, venceEpochMs: true, restanteMs: true, masTiempoUsado: true } satisfies Record<keyof RelojVista, true>;
const RONDA = { numero: true, total: true, multiplicador: true } satisfies Record<keyof RondaVista, true>;
const PREGUNTA = { categoria: true, texto: true } satisfies Record<keyof PreguntaVista, true>;
const CASILLA = { numero: true, revelada: true, texto: true, puntos: true } satisfies Record<keyof CasillaVista, true>;
const INTENTO = { equipo: true, jugador: true, noEsta: true, numero: true, texto: true, puntos: true } satisfies Record<keyof IntentoVista, true>;
const MUERTE_SUBITA = { habla: true, ciclo: true, deCiclos: true } satisfies Record<keyof MuerteSubitaVista, true>;
const LIBRE = { id: true, categoria: true, texto: true } satisfies Record<keyof PreguntaLibreVista, true>;
const FALLO = { id: true, tipo: true, equipo: true } satisfies Record<keyof FalloVista, true>;
const AUDIO = { volumen: true, silenciado: true, musica: true, efectos: true, volumenMusica: true } satisfies Record<keyof AudioVista, true>;
const TABLERO_STAFF = { conectado: true, sonidoActivo: true } satisfies Record<keyof TableroVista, true>;
const TABLERO = { comun: true, pregunta: true, casillas: true, aviso: true, fallo: true, audio: true } satisfies Record<keyof VistaTablero, true>;
const STAFF = {
  comun: true, pregunta: true, casillas: true, comandosPermitidos: true, puedeDeshacer: true, ultimaAccion: true,
  aviso: true, preguntasLibres: true, beneficiario: true, restantesPorMostrar: true, audio: true, preguntaEnTablero: true, tablero: true, cambioPreguntaPendiente: true,
} satisfies Record<keyof VistaStaff, true>;
const PRESENTADOR = { comun: true, pregunta: true, casillas: true, guion: true, siguiente: true } satisfies Record<keyof VistaPresentador, true>;
const SOBRE_COMANDO = { tipo: true, commandId: true, turnoId: true, payload: true } satisfies Record<keyof SobreComando, true>;

// Valores de las uniones de texto.
const FASES = {
  Preparando: true, CaraACara: true, Control: true, Robo: true, FinRonda: true, Desempate: true,
  PreguntasAgotadas: true, Terminada: true, Abandonada: true,
} satisfies Record<Fase, true>;
const EQUIPOS = { A: true, B: true } satisfies Record<Equipo, true>;
const PAUSAS = { Operativa: true, Sistema: true, Recuperada: true } satisfies Record<TipoPausa, true>;
const FALLOS = { CaraACara: true, Turno: true, Robo: true } satisfies Record<TipoFallo, true>;
const RELOJES = { CaraACara: true, Turno: true, Robo: true } satisfies Record<TipoReloj, true>;
const RECHAZOS = {
  NoPermitido: true, EstadoInvalido: true, TurnoObsoleto: true, DatosInvalidos: true, PreguntasInsuficientes: true,
} satisfies Record<CodigoRechazo, true>;
void RECHAZOS;

/** Campos del payload de cada comando (opcionales incluidos). */
const PAYLOADS = {
  EmpezarPartida: [], SiguienteRonda: [], TerminarPartida: [], CambiarModoManual: ['activo'], AlternarPreguntaEnTablero: [], AjustarAudio: ['volumen', 'silenciado', 'musica', 'efectos', 'volumenMusica'], MarcarPrimero: ['equipo'],
  OtraVez: [], ResponderCara: ['numero'], RepetidaCara: [], CambiarPreguntaMuerteSubita: [], SeguirMuerteSubita: [], AsignarControl: ['equipo'], ElegirPregunta: ['preguntaId'],
  LanzarMoneda: [], YaRepeti: [], Revelar: ['numero'], MarcarX: [], MarcarRepetida: [], DarMasTiempo: [],
  ResponderRobo: ['numero'], RepetidaRobo: [], ConfirmarReparto: ['equipo'], RevelarRestante: ['numero'], RevelarRestantes: [],
  AjustarMarcador: ['equipo', 'puntos', 'motivo'], Pausar: [], Reanudar: [], Deshacer: [], RelojVencido: ['timerId', 'generacion'],
} satisfies { [T in TipoComando]: (keyof PayloadsComando[T])[] };

const claves = (o: object | null) => Object.keys(o ?? {}).sort();
const de = (o: object) => Object.keys(o).sort();
const enUnion = (valor: unknown, union: object) => typeof valor === 'string' && valor in union;

function revisarComun(c: (typeof golden.vistas.tablero)['comun']) {
  expect(claves(c)).toEqual(de(COMUN));
  expect(claves(c.a)).toEqual(de(EQUIPO));
  expect(claves(c.b)).toEqual(de(EQUIPO));
  expect(claves(c.reloj)).toEqual(de(RELOJ));
  expect(claves(c.ronda)).toEqual(de(RONDA));
  expect(claves(c.muerteSubita)).toEqual(de(MUERTE_SUBITA));
  expect(enUnion(c.muerteSubita.habla, EQUIPOS)).toBe(true);
  for (const i of c.intentos) {
    expect(claves(i)).toEqual(de(INTENTO));
    expect(enUnion(i.equipo, EQUIPOS)).toBe(true);
  }
  expect(enUnion(c.fase, FASES)).toBe(true);
  expect(enUnion(c.pausa, PAUSAS)).toBe(true);
  expect(enUnion(c.reloj.tipo, RELOJES)).toBe(true);
  expect(enUnion(c.ganador, EQUIPOS)).toBe(true);
  expect(enUnion(c.primeroEnCara, EQUIPOS)).toBe(true);
}

describe('Contrato contra el golden de C#', () => {
  const { tablero, staff, presentador } = golden.vistas;

  it('VistaTablero tiene los mismos campos', () => {
    expect(claves(tablero)).toEqual(de(TABLERO));
    revisarComun(tablero.comun);
    expect(claves(tablero.pregunta)).toEqual(de(PREGUNTA));
    tablero.casillas.forEach((c) => expect(claves(c)).toEqual(de(CASILLA)));
    expect(claves(tablero.fallo)).toEqual(de(FALLO));
    expect(claves(tablero.audio)).toEqual(de(AUDIO));
    expect(enUnion(tablero.fallo.tipo, FALLOS)).toBe(true);
    expect(enUnion(tablero.fallo.equipo, EQUIPOS)).toBe(true);
  });

  it('VistaStaff tiene los mismos campos y comandosPermitidos está en TipoComando', () => {
    expect(claves(staff)).toEqual(de(STAFF));
    expect(claves(staff.audio)).toEqual(de(AUDIO));
    expect(claves(staff.tablero)).toEqual(de(TABLERO_STAFF));
    revisarComun(staff.comun);
    staff.preguntasLibres.forEach((p) => expect(claves(p)).toEqual(de(LIBRE)));
    expect(staff.restantesPorMostrar.every((n) => typeof n === 'number')).toBe(true);
    for (const t of staff.comandosPermitidos) expect(enUnion(t, PAYLOADS), t).toBe(true);
  });

  it('VistaPresentador tiene los mismos campos', () => {
    expect(claves(presentador)).toEqual(de(PRESENTADOR));
    revisarComun(presentador.comun);
  });

  it('los comandos del catálogo C# son exactamente los de PayloadsComando, con los mismos campos', () => {
    expect(golden.comandos.map((c) => c.tipo).sort()).toEqual(de(PAYLOADS));
    for (const c of golden.comandos) {
      expect(claves(c), c.tipo).toEqual(de(SOBRE_COMANDO));
      expect(claves(c.payload), c.tipo).toEqual([...PAYLOADS[c.tipo as TipoComando]].sort());
    }
  });
});
