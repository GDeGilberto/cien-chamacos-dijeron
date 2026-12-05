import { TestBed } from '@angular/core/testing';
import { API_JUEGO, ApiJuego } from './api-juego';
import { ConexionJuego } from './conexion-juego';
import { SeguidorDePartida } from './seguidor-de-partida';

describe('SeguidorDePartida', () => {
  let respuestas: (() => Promise<string | null>)[];
  let iniciadas: string[];
  let llamadas: number;

  beforeEach(() => {
    vi.useFakeTimers();
    respuestas = [];
    iniciadas = [];
    llamadas = 0;
    const api: Partial<ApiJuego> = {
      partidaActual: () => {
        llamadas++;
        return (respuestas.shift() ?? (() => Promise.resolve('p1')))();
      },
    };
    TestBed.configureTestingModule({
      providers: [
        SeguidorDePartida,
        { provide: API_JUEGO, useValue: api },
        { provide: ConexionJuego, useValue: { iniciar: (_: string, id: string) => iniciadas.push(id) } },
      ],
    });
  });
  afterEach(() => vi.useRealTimers());

  it('conserva la partida si falla la red o si ya no hay partida activa', async () => {
    const s = TestBed.inject(SeguidorDePartida);
    respuestas = [() => Promise.resolve('p1'), () => Promise.reject(new Error('red')), () => Promise.resolve(null)];
    s.iniciar('Tablero');
    await vi.advanceTimersByTimeAsync(0);
    expect(s.partidaId()).toBe('p1');
    await vi.advanceTimersByTimeAsync(3000);
    expect(s.partidaId()).toBe('p1');
    await vi.advanceTimersByTimeAsync(3000);
    expect(s.partidaId()).toBe('p1');
    expect(iniciadas).toEqual(['p1']);
  });

  it('sin partida conocida y sin partida activa: ""', async () => {
    const s = TestBed.inject(SeguidorDePartida);
    respuestas = [() => Promise.resolve(null)];
    s.iniciar('Tablero');
    await vi.advanceTimersByTimeAsync(0);
    expect(s.partidaId()).toBe('');
  });

  it('nunca hay dos cadenas de sondeo y se detiene al destruirse', async () => {
    const s = TestBed.inject(SeguidorDePartida);
    s.iniciar('Tablero');
    s.usar('p2');
    s.usar('p3');
    await vi.advanceTimersByTimeAsync(0);
    const antes = llamadas;
    await vi.advanceTimersByTimeAsync(3000);
    expect(llamadas - antes).toBe(1);
    TestBed.resetTestingModule();
    const despues = llamadas;
    await vi.advanceTimersByTimeAsync(30000);
    expect(llamadas).toBe(despues);
  });
});
