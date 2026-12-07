// Banco de preguntas que edita el staff (D-40, docs/06-contratos.md "Preguntas"). Los límites y las reglas son los del
// servidor (FuenteDePreguntasCsv.Validar): si cambian allá, cambian aquí.

export const MIN_RESPUESTAS = 3;
export const MAX_RESPUESTAS = 8;
export const MAX_CATEGORIA = 40;
export const MAX_PREGUNTA = 200;
export const MAX_RESPUESTA = 80;
/** Preguntas válidas que hacen falta para empezar una partida (D-14). */
export const MINIMO_PARA_EMPEZAR = 8;
/** Tamaño máximo del CSV que acepta Importar (1 MiB). */
export const MAX_BYTES_IMPORTAR = 1024 * 1024;

export interface RespuestaGuardada {
  numero: number;
  texto: string;
  puntos: number;
}

export interface PreguntaGuardada {
  id: string;
  categoria: string;
  pregunta: string;
  respuestas: RespuestaGuardada[];
}

export interface LineaDescartada {
  linea: number;
  mensaje: string;
}

/** `GET /api/preguntas`. */
export interface ListaPreguntas {
  preguntas: PreguntaGuardada[];
  descartadas: LineaDescartada[];
  total: number;
  minimoParaEmpezar: number;
  advertencia: string | null;
}

/** Respuesta de crear, editar y eliminar. */
export interface CambioPregunta {
  pregunta: PreguntaGuardada;
  total: number;
  advertencia: string | null;
}

/** Respuesta de `PUT /api/preguntas/orden` y `POST /api/preguntas/revolver` (D-42): el banco en su orden nuevo. */
export interface ResultadoOrden {
  preguntas: PreguntaGuardada[];
  total: number;
  advertencia: string | null;
}

export type ModoImportacion = 'reemplazar' | 'combinar';

/** `POST /api/preguntas/importar`. Con `aplicar: false` es una vista previa: no cambia nada. */
export interface ResultadoImportacion {
  modo: string;
  aplicado: boolean;
  validas: number;
  invalidas: number;
  errores: LineaDescartada[];
  nuevas: number;
  actualizadas: number;
  totalResultante: number;
  advertencia: string | null;
  motivo: string | null;
}

/** Lo que se manda al crear o editar una pregunta. */
export interface PreguntaEditada {
  categoria: string;
  pregunta: string;
  respuestas: { texto: string; puntos: number }[];
}

/** Lo que el staff escribe: los puntos van como texto para poder avisar de "2,5" o "abc". */
export interface FilaBorrador {
  texto: string;
  puntos: string;
}

export interface Borrador {
  categoria: string;
  pregunta: string;
  filas: FilaBorrador[];
}

export interface ErroresBorrador {
  categoria: string | null;
  pregunta: string | null;
  /** Un mensaje por fila (null si está bien). */
  filas: (string | null)[];
  /** Errores de conjunto (menos de 3 respuestas...). */
  general: string[];
  valido: boolean;
}

/** Error del servidor con su estado HTTP y, si lo dijo, el motivo. */
export class ErrorApi extends Error {
  constructor(
    readonly estado: number,
    mensaje: string,
  ) {
    super(mensaje);
  }
}

export const filaVacia = (): FilaBorrador => ({ texto: '', puntos: '' });

export function borradorVacio(): Borrador {
  return { categoria: '', pregunta: '', filas: [filaVacia(), filaVacia(), filaVacia(), filaVacia()] };
}

export function borradorDe(p: PreguntaGuardada): Borrador {
  return {
    categoria: p.categoria,
    pregunta: p.pregunta,
    filas: [...p.respuestas].sort((a, b) => b.puntos - a.puntos).map((r) => ({ texto: r.texto, puntos: String(r.puntos) })),
  };
}

const ENTERO_POSITIVO = /^\d+$/;

/** Los mismos criterios del servidor, en vivo mientras se escribe (R-PRG-01, D-08). */
export function validarBorrador(b: Borrador): ErroresBorrador {
  const filas: (string | null)[] = b.filas.map(() => null);
  const general: string[] = [];
  const categoria = !b.categoria.trim()
    ? 'Falta la categoría'
    : b.categoria.trim().length > MAX_CATEGORIA
      ? `La categoría pasa de ${MAX_CATEGORIA} caracteres`
      : null;
  const pregunta = !b.pregunta.trim()
    ? 'Falta la pregunta'
    : b.pregunta.trim().length > MAX_PREGUNTA
      ? `La pregunta pasa de ${MAX_PREGUNTA} caracteres`
      : null;

  const usadas: { i: number; puntos: number }[] = [];
  b.filas.forEach((f, i) => {
    const texto = f.texto.trim();
    const puntos = f.puntos.trim();
    if (!texto && !puntos) return;
    if (!texto) filas[i] = 'Falta el texto de la respuesta';
    else if (texto.length > MAX_RESPUESTA) filas[i] = `La respuesta pasa de ${MAX_RESPUESTA} caracteres`;
    else if (!puntos) filas[i] = 'Faltan los puntos';
    else if (!ENTERO_POSITIVO.test(puntos) || Number(puntos) <= 0) filas[i] = 'Los puntos deben ser un entero positivo';
    else usadas.push({ i, puntos: Number(puntos) });
  });

  for (const u of usadas) {
    if (usadas.some((o) => o.i !== u.i && o.puntos === u.puntos)) filas[u.i] = `Hay otra respuesta con ${u.puntos} puntos; no pueden repetirse`;
  }

  const conTexto = b.filas.filter((f) => f.texto.trim() || f.puntos.trim()).length;
  if (conTexto < MIN_RESPUESTAS) general.push(`Faltan respuestas: hacen falta de ${MIN_RESPUESTAS} a ${MAX_RESPUESTAS} (tienes ${conTexto})`);
  if (conTexto > MAX_RESPUESTAS) general.push(`Hay demasiadas respuestas: el máximo es ${MAX_RESPUESTAS}`);

  const valido = !categoria && !pregunta && general.length === 0 && filas.every((f) => f === null);
  return { categoria, pregunta, filas, general, valido };
}

/** Del borrador a lo que recibe el servidor: sin filas vacías y de mayor a menor puntos. */
export function aEditada(b: Borrador): PreguntaEditada {
  return {
    categoria: b.categoria.trim(),
    pregunta: b.pregunta.trim(),
    respuestas: b.filas
      .filter((f) => f.texto.trim() || f.puntos.trim())
      .map((f) => ({ texto: f.texto.trim(), puntos: Number(f.puntos.trim()) }))
      .sort((a, c) => c.puntos - a.puntos),
  };
}

/** Ordena las filas de mayor a menor puntos; las incompletas (sin número) van al final, en su orden. */
export function ordenarFilas(filas: FilaBorrador[]): FilaBorrador[] {
  const valor = (f: FilaBorrador) => (ENTERO_POSITIVO.test(f.puntos.trim()) ? Number(f.puntos.trim()) : -1);
  return filas
    .map((f, i) => ({ f, i }))
    .sort((a, b) => valor(b.f) - valor(a.f) || a.i - b.i)
    .map((x) => x.f);
}

/** Quita acentos y mayúsculas para que el buscador encuentre "navidad" con "NAVIDAD" o "piñata" con "pinata". */
export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

export function coincide(p: PreguntaGuardada, busqueda: string): boolean {
  const q = normalizar(busqueda.trim());
  if (!q) return true;
  return normalizar([p.id, p.categoria, p.pregunta, ...p.respuestas.map((r) => r.texto)].join(' ')).includes(q);
}
