import { ErrorApi } from '../preguntas';
import { barajar, BancoSimulado } from './banco-simulado';

const ids = (b: BancoSimulado) => b.listar().preguntas.map((p) => p.id);

describe('BancoSimulado: orden (D-42)', () => {
  it('ordena con los mismos ids y devuelve el banco en el orden nuevo', () => {
    const b = new BancoSimulado();
    const nuevo = [...ids(b)].reverse();
    const r = b.ordenar(nuevo);
    expect(r.preguntas.map((p) => p.id)).toEqual(nuevo);
    expect(ids(b)).toEqual(nuevo);
  });

  it('rechaza con 400 una lista vacía o con repetidos y con 409 si no son los mismos ids', () => {
    const b = new BancoSimulado();
    const original = ids(b);
    const estado = (f: () => unknown) => {
      try {
        f();
      } catch (e) {
        return (e as ErrorApi).estado;
      }
      return 0;
    };
    expect(estado(() => b.ordenar([]))).toBe(400);
    expect(estado(() => b.ordenar([original[0], original[0], ...original.slice(2)]))).toBe(400);
    expect(estado(() => b.ordenar(original.slice(1)))).toBe(409);
    expect(estado(() => b.ordenar([...original.slice(1), 'P99']))).toBe(409);
    expect(ids(b)).toEqual(original);
  });

  it('revolver conserva el contenido y siempre cambia el orden', () => {
    const b = new BancoSimulado();
    const antes = ids(b);
    for (let i = 0; i < 10; i++) {
      const previo = ids(b);
      b.revolver();
      expect(ids(b)).not.toEqual(previo);
      expect([...ids(b)].sort()).toEqual([...antes].sort());
    }
  });

  it('barajar (Fisher-Yates) no toca la lista original y cubre todas las posiciones', () => {
    const lista = [1, 2, 3, 4];
    const posiciones = new Set<number>();
    for (let i = 0; i < 200; i++) posiciones.add(barajar(lista).indexOf(1));
    expect(lista).toEqual([1, 2, 3, 4]);
    expect(posiciones.size).toBe(4);
  });
});
