import {
  aEditada,
  Borrador,
  CambioPregunta,
  ErrorApi,
  LineaDescartada,
  ListaPreguntas,
  MAX_BYTES_IMPORTAR,
  MINIMO_PARA_EMPEZAR,
  ModoImportacion,
  PreguntaEditada,
  PreguntaGuardada,
  ResultadoImportacion,
  ResultadoOrden,
  validarBorrador,
} from '../preguntas';
import { PREGUNTAS_DEMO, PreguntaSim } from './preguntas-demo';

const aGuardada = (q: PreguntaSim): PreguntaGuardada => ({
  id: q.id,
  categoria: q.categoria,
  pregunta: q.texto,
  respuestas: q.respuestas.map((r) => ({ ...r })),
});

function deEditada(id: string, e: PreguntaEditada): PreguntaSim {
  return {
    id,
    categoria: e.categoria,
    texto: e.pregunta,
    respuestas: [...e.respuestas].sort((a, b) => b.puntos - a.puntos).map((r, i) => ({ numero: i + 1, texto: r.texto, puntos: r.puntos })),
  };
}

const avisoDeMinimo = (total: number) =>
  total >= MINIMO_PARA_EMPEZAR ? null : `Hay ${total} preguntas válidas; para empezar una partida hacen falta al menos ${MINIMO_PARA_EMPEZAR} (D-14)`;

/** Celdas de un CSV (RFC 4180 básico: comillas dobles, comas y saltos de línea dentro de comillas). */
export function filasCsv(texto: string): { linea: number; campos: string[] }[] {
  const salida: { linea: number; campos: string[] }[] = [];
  let campos: string[] = [];
  let campo = '';
  let comillas = false;
  let linea = 1;
  let inicio = 1;
  const cerrar = () => {
    campos.push(campo);
    campo = '';
    if (campos.some((c) => c.trim())) salida.push({ linea: inicio, campos });
    campos = [];
  };
  const t = texto.replace(/^\uFEFF/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (comillas) {
      if (c === '"' && t[i + 1] === '"') {
        campo += '"';
        i++;
      } else if (c === '"') comillas = false;
      else {
        if (c === '\n') linea++;
        campo += c;
      }
    } else if (c === '"') comillas = true;
    else if (c === ',') {
      campos.push(campo);
      campo = '';
    } else if (c === '\n') {
      cerrar();
      linea++;
      inicio = linea;
    } else if (c !== '\r') campo += c;
  }
  if (campo || campos.length) cerrar();
  return salida;
}

/**
 * El banco de preguntas del servidor de juguete (demos y pruebas). Imita a `/api/preguntas` con los mismos
 * criterios del servidor real; los mensajes son los de la validación del front.
 */
export class BancoSimulado {
  private lista: PreguntaSim[] = PREGUNTAS_DEMO.map((q) => ({ ...q, respuestas: q.respuestas.map((r) => ({ ...r })) }));

  /** Lo que usa la siguiente partida: el banco actual si alcanza para empezar (D-14); si no, el de la demo. */
  paraPartida(): PreguntaSim[] | undefined {
    return this.lista.length >= MINIMO_PARA_EMPEZAR ? this.lista.map((q) => ({ ...q, respuestas: q.respuestas.map((r) => ({ ...r })) })) : undefined;
  }

  listar(): ListaPreguntas {
    return {
      preguntas: this.lista.map(aGuardada),
      descartadas: [],
      total: this.lista.length,
      minimoParaEmpezar: MINIMO_PARA_EMPEZAR,
      advertencia: avisoDeMinimo(this.lista.length),
    };
  }

  guardar(id: string | null, e: PreguntaEditada): CambioPregunta {
    const motivo = motivoInvalido(e);
    if (motivo) throw new ErrorApi(400, motivo);
    if (id === null) {
      const nueva = deEditada(this.siguienteId(), e);
      this.lista.push(nueva);
      return this.cambio(nueva);
    }
    const i = this.lista.findIndex((q) => q.id === id);
    if (i < 0) throw new ErrorApi(404, 'No existe esa pregunta');
    this.lista[i] = deEditada(id, e);
    return this.cambio(this.lista[i]);
  }

  eliminar(id: string): CambioPregunta {
    const i = this.lista.findIndex((q) => q.id === id);
    if (i < 0) throw new ErrorApi(404, 'No existe esa pregunta');
    const [quitada] = this.lista.splice(i, 1);
    return this.cambio(quitada);
  }

  importar(csv: string, modo: ModoImportacion, aplicar: boolean): ResultadoImportacion {
    if (csv.length > MAX_BYTES_IMPORTAR) throw new ErrorApi(413, 'El archivo es demasiado grande');
    const leidas: PreguntaSim[] = [];
    const errores: LineaDescartada[] = [];
    const ids = new Set<string>();
    filasCsv(csv).forEach(({ linea, campos }, n) => {
      if (n === 0 && campos[0].trim().toLowerCase() === 'id') return;
      const [id = '', categoria = '', pregunta = '', ...resto] = campos.map((c) => c.trim());
      const filas = [];
      for (let k = 0; k < resto.length; k += 2) if (resto[k] || resto[k + 1]) filas.push({ texto: resto[k] ?? '', puntos: resto[k + 1] ?? '' });
      const borrador: Borrador = { categoria, pregunta, filas };
      const errs = validarBorrador(borrador);
      const motivo = !id ? 'Falta el id' : ids.has(id.toLowerCase()) ? `El id ${id} está repetido` : motivoDe(errs);
      if (motivo) errores.push({ linea, mensaje: motivo });
      else {
        ids.add(id.toLowerCase());
        leidas.push(deEditada(id, aEditada(borrador)));
      }
    });
    let resultado = modo === 'reemplazar' ? [...leidas] : [...this.lista];
    let nuevas = 0;
    let actualizadas = 0;
    if (modo === 'reemplazar') nuevas = leidas.length;
    else {
      for (const q of leidas) {
        const i = resultado.findIndex((x) => x.id.toLowerCase() === q.id.toLowerCase());
        if (i >= 0) {
          resultado[i] = q;
          actualizadas++;
        } else {
          resultado = [...resultado, q];
          nuevas++;
        }
      }
    }
    const motivo = leidas.length === 0 ? 'El archivo no trae ninguna pregunta válida; no se cambió nada' : null;
    const aplicado = aplicar && !motivo;
    if (aplicado) this.lista = resultado;
    return {
      modo,
      aplicado,
      validas: leidas.length,
      invalidas: errores.length,
      errores,
      nuevas,
      actualizadas,
      totalResultante: resultado.length,
      advertencia: avisoDeMinimo(resultado.length),
      motivo,
    };
  }

  /** D-42: los ids deben ser exactamente los del banco (400 si la lista no es válida, 409 si el banco cambió). */
  ordenar(ids: string[]): ResultadoOrden {
    if (!ids.length || ids.some((id) => !id.trim())) throw new ErrorApi(400, 'Falta la lista de ids en el orden nuevo');
    if (new Set(ids.map((id) => id.toLowerCase())).size !== ids.length) throw new ErrorApi(400, 'La lista trae ids repetidos');
    const porId = new Map(this.lista.map((q) => [q.id.toLowerCase(), q]));
    if (ids.length !== porId.size || ids.some((id) => !porId.has(id.toLowerCase()))) {
      throw new ErrorApi(409, 'El banco cambió: recarga la lista antes de ordenar');
    }
    this.lista = ids.map((id) => porId.get(id.toLowerCase())!);
    return this.orden();
  }

  /** D-42: baraja todo (Fisher-Yates); con 2 o más preguntas el orden siempre cambia. */
  revolver(azar: () => number = Math.random): ResultadoOrden {
    const antes = this.lista.map((q) => q.id).join();
    let nueva = barajar(this.lista, azar);
    for (let i = 0; i < 20 && this.lista.length > 1 && nueva.map((q) => q.id).join() === antes; i++) nueva = barajar(this.lista, azar);
    this.lista = nueva;
    return this.orden();
  }

  exportar(): string {
    const celda = (v: string) => {
      const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
      return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
    };
    const cabecera = ['id', 'categoria', 'pregunta', ...Array.from({ length: 8 }, (_, i) => [`respuesta${i + 1}`, `puntos${i + 1}`]).flat()];
    const filas = this.lista.map((q) => {
      const r = Array.from({ length: 8 }, (_, i) => (q.respuestas[i] ? [celda(q.respuestas[i].texto), String(q.respuestas[i].puntos)] : ['', ''])).flat();
      return [celda(q.id), celda(q.categoria), celda(q.texto), ...r].join(',');
    });
    return [cabecera.join(','), ...filas].join('\n') + '\n';
  }

  private orden(): ResultadoOrden {
    return { preguntas: this.lista.map(aGuardada), total: this.lista.length, advertencia: avisoDeMinimo(this.lista.length) };
  }

  private cambio(q: PreguntaSim): CambioPregunta {
    return { pregunta: aGuardada(q), total: this.lista.length, advertencia: avisoDeMinimo(this.lista.length) };
  }

  private siguienteId(): string {
    const numero = Math.max(0, ...this.lista.map((q) => Number(/(\d+)$/.exec(q.id)?.[1] ?? 0))) + 1;
    return `P${numero}`;
  }
}

/** Fisher-Yates sobre una copia. */
export function barajar<T>(elementos: readonly T[], azar: () => number = Math.random): T[] {
  const copia = [...elementos];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

function motivoDe(e: ReturnType<typeof validarBorrador>): string | null {
  return e.categoria ?? e.pregunta ?? e.general[0] ?? e.filas.find((f) => f !== null) ?? null;
}

function motivoInvalido(e: PreguntaEditada): string | null {
  return motivoDe(
    validarBorrador({
      categoria: e.categoria,
      pregunta: e.pregunta,
      filas: e.respuestas.map((r) => ({ texto: r.texto, puntos: String(r.puntos) })),
    }),
  );
}
