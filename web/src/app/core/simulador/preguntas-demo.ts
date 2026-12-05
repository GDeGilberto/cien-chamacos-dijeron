/** Banco de preguntas ficticio para el simulador (datos de ejemplo, docs/03-reglas-del-juego.md §3). */
export interface RespuestaSim {
  numero: number;
  texto: string;
  puntos: number;
}

export interface PreguntaSim {
  id: string;
  categoria: string;
  texto: string;
  respuestas: RespuestaSim[];
}

function p(id: string, categoria: string, texto: string, respuestas: [string, number][]): PreguntaSim {
  return { id, categoria, texto, respuestas: respuestas.map(([t, puntos], i) => ({ numero: i + 1, texto: t, puntos })) };
}

/** P1–P4 rondas, P5–P6 reemplazo, P7–P8 desempate (D-14). */
export const PREGUNTAS_DEMO: PreguntaSim[] = [
  p('P1', 'FIESTAS Y TRADICIONES', 'Nombra algo que se come en una posada mexicana', [
    ['TAMALES', 30],
    ['PONCHE', 24],
    ['BUÑUELOS', 16],
    ['POZOLE', 12],
    ['BOLO / AGUINALDO', 10],
    ['ROMERITOS', 8],
  ]),
  p('P2', 'NAVIDAD', 'Nombra algo que se cuelga en el árbol de Navidad', [
    ['ESFERAS', 34],
    ['LUCES', 26],
    ['ESTRELLA', 15],
    ['ESCARCHA', 11],
    ['BASTONES', 7],
  ]),
  p('P3', 'COCINA', 'Nombra un ingrediente del ponche navideño', [
    ['GUAYABA', 28],
    ['CAÑA', 22],
    ['TEJOCOTE', 18],
    ['CANELA', 14],
    ['PIÑA', 9],
    ['CIRUELA PASA', 6],
  ]),
  p('P4', 'FIESTAS Y TRADICIONES', 'Nombra algo que se rompe en una posada', [
    ['PIÑATA', 45],
    ['PLATOS', 20],
    ['VASOS', 13],
    ['LA DIETA', 9],
  ]),
  p('P5', 'MÚSICA', 'Nombra un villancico', [
    ['NOCHE DE PAZ', 31],
    ['CAMPANA SOBRE CAMPANA', 25],
    ['LOS PECES EN EL RÍO', 19],
    ['EL TAMBORILERO', 12],
    ['BLANCA NAVIDAD', 8],
  ]),
  p('P6', 'FAMILIA', 'Nombra a quién visitas en Navidad', [
    ['ABUELOS', 40],
    ['TÍOS', 22],
    ['PRIMOS', 15],
    ['SUEGROS', 10],
  ]),
  p('P7', 'NAVIDAD', 'Nombra un regalo típico de Navidad', [
    ['JUGUETES', 34],
    ['ROPA', 22],
    ['PERFUME', 14],
    ['CALCETINES', 12],
    ['DINERO', 10],
    ['CELULAR', 8],
  ]),
  p('P8', 'NAVIDAD', 'Nombra algo que se pone en un nacimiento', [
    ['NIÑO DIOS', 33],
    ['VIRGEN', 24],
    ['BURRITO', 17],
    ['PASTORES', 13],
    ['HENO', 9],
  ]),
];

export const INDICE_REEMPLAZO = 4;
export const INDICE_DESEMPATE = 6;
