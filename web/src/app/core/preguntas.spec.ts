import { aEditada, Borrador, borradorVacio, coincide, ordenarFilas, PreguntaGuardada, validarBorrador } from './preguntas';

const bueno = (): Borrador => ({
  categoria: 'Posada',
  pregunta: 'Nombra algo',
  filas: [
    { texto: 'Uno', puntos: '30' },
    { texto: 'Dos', puntos: '20' },
    { texto: 'Tres', puntos: '10' },
  ],
});

describe('validarBorrador (mismos criterios del servidor)', () => {
  it('acepta de 3 a 8 respuestas con puntos enteros distintos', () => {
    expect(validarBorrador(bueno()).valido).toBe(true);
    const ocho = { ...bueno(), filas: Array.from({ length: 8 }, (_, i) => ({ texto: `R${i}`, puntos: String(i + 1) })) };
    expect(validarBorrador(ocho).valido).toBe(true);
  });

  it('un borrador vacío no es válido y pide al menos 3 respuestas', () => {
    const e = validarBorrador(borradorVacio());
    expect(e.valido).toBe(false);
    expect(e.general[0]).toContain('de 3 a 8');
    expect(e.categoria).toBe('Falta la categoría');
    expect(e.pregunta).toBe('Falta la pregunta');
  });

  it('con menos de 3 respuestas avisa cuántas tiene', () => {
    const b = bueno();
    b.filas[2] = { texto: '', puntos: '' };
    expect(validarBorrador(b).general[0]).toContain('tienes 2');
  });

  it('marca los puntos repetidos en las dos filas (D-08)', () => {
    const b = bueno();
    b.filas[1].puntos = '30';
    const e = validarBorrador(b);
    expect(e.valido).toBe(false);
    expect(e.filas[0]).toContain('no pueden repetirse');
    expect(e.filas[1]).toContain('no pueden repetirse');
    expect(e.filas[2]).toBeNull();
  });

  it.each(['2.5', '2,5', 'abc', '0', '-3', '1e3'])('rechaza los puntos %s', (puntos) => {
    const b = bueno();
    b.filas[0].puntos = puntos;
    expect(validarBorrador(b).filas[0]).toBe('Los puntos deben ser un entero positivo');
  });

  it('pide texto o puntos cuando solo hay uno de los dos', () => {
    const b = bueno();
    b.filas[0].texto = '';
    expect(validarBorrador(b).filas[0]).toBe('Falta el texto de la respuesta');
    b.filas[0] = { texto: 'Uno', puntos: '' };
    expect(validarBorrador(b).filas[0]).toBe('Faltan los puntos');
  });

  it('respeta los límites de longitud', () => {
    const b = bueno();
    b.pregunta = 'x'.repeat(201);
    b.categoria = 'x'.repeat(41);
    b.filas[0].texto = 'x'.repeat(81);
    const e = validarBorrador(b);
    expect(e.pregunta).toContain('200');
    expect(e.categoria).toContain('40');
    expect(e.filas[0]).toContain('80');
  });

  it('más de 8 respuestas no es válido', () => {
    const nueve = { ...bueno(), filas: Array.from({ length: 9 }, (_, i) => ({ texto: `R${i}`, puntos: String(i + 1) })) };
    expect(validarBorrador(nueve).general[0]).toContain('máximo es 8');
  });
});

describe('aEditada y ordenarFilas', () => {
  it('manda las respuestas de mayor a menor, sin filas vacías y sin espacios sobrantes', () => {
    const b: Borrador = {
      categoria: ' Posada ',
      pregunta: ' Algo ',
      filas: [
        { texto: ' Poco ', puntos: '5' },
        { texto: '', puntos: '' },
        { texto: 'Mucho', puntos: '50' },
        { texto: 'Medio', puntos: ' 20 ' },
      ],
    };
    expect(aEditada(b)).toEqual({
      categoria: 'Posada',
      pregunta: 'Algo',
      respuestas: [
        { texto: 'Mucho', puntos: 50 },
        { texto: 'Medio', puntos: 20 },
        { texto: 'Poco', puntos: 5 },
      ],
    });
  });

  it('ordenarFilas deja las incompletas al final', () => {
    const r = ordenarFilas([
      { texto: 'a', puntos: '' },
      { texto: 'b', puntos: '3' },
      { texto: 'c', puntos: '9' },
    ]);
    expect(r.map((f) => f.texto)).toEqual(['c', 'b', 'a']);
  });
});

describe('coincide (buscador)', () => {
  const p: PreguntaGuardada = {
    id: 'P07',
    categoria: 'Navidad',
    pregunta: 'Nombra algo que se rompe en una posada',
    respuestas: [{ numero: 1, texto: 'Piñata', puntos: 45 }],
  };

  it.each(['pinata', 'NAVIDAD', 'p07', 'se rompe', ''])('encuentra por %s', (q) => expect(coincide(p, q)).toBe(true));
  it('no encuentra lo que no está', () => expect(coincide(p, 'tamales')).toBe(false));
});
