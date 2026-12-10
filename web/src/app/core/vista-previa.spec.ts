import { TestBed } from '@angular/core/testing';
import { fabricaFalsa } from './audio-falso.testing';
import { MS_VISTA_PREVIA } from './musica';
import { FABRICA_AUDIO, VistaPrevia } from './vista-previa';

function montar() {
  const f = fabricaFalsa();
  TestBed.configureTestingModule({ providers: [{ provide: FABRICA_AUDIO, useValue: f.fabrica }, VistaPrevia] });
  return { ...f, previa: TestBed.inject(VistaPrevia) };
}

describe('VistaPrevia', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('reproduce la url pedida y solo suena una a la vez', () => {
    const { previa, creados } = montar();
    previa.alternar('a', 'https://x/a.mp3');
    expect(creados[0].src).toBe('https://x/a.mp3');
    expect(creados[0].jugando).toBe(true);
    previa.alternar('b', 'https://x/b.mp3');
    expect(creados[0].jugando).toBe(false);
    expect(creados[1].jugando).toBe(true);
    expect(previa.sonando()).toBe('b');
  });

  it('tocar la que suena la detiene', () => {
    const { previa, creados } = montar();
    previa.alternar('a', 'u');
    previa.alternar('a', 'u');
    expect(creados[0].jugando).toBe(false);
    expect(previa.sonando()).toBeNull();
  });

  it('se corta sola a los 25 s', () => {
    const { previa, creados } = montar();
    previa.alternar('a', 'u');
    vi.advanceTimersByTime(MS_VISTA_PREVIA - 1);
    expect(previa.sonando()).toBe('a');
    vi.advanceTimersByTime(1);
    expect(previa.sonando()).toBeNull();
    expect(creados[0].jugando).toBe(false);
  });

  it('si el audio falla (error o play rechazado) avisa de esa canción', async () => {
    const { previa, creados } = montar();
    previa.alternar('a', 'u');
    creados[0].emitir('error');
    expect(previa.fallo()).toBe('a');
    expect(previa.sonando()).toBeNull();
    previa.alternar('b', 'u');
    expect(previa.fallo()).toBeNull();
  });

  it('play rechazado cuenta como fallo', async () => {
    const f = fabricaFalsa();
    const fabrica = () => {
      const a = f.fabrica();
      a.rechazaPlay = true;
      return a;
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: FABRICA_AUDIO, useValue: fabrica }, VistaPrevia] });
    const previa = TestBed.inject(VistaPrevia);
    previa.alternar('a', 'u');
    await vi.advanceTimersByTimeAsync(0);
    expect(previa.fallo()).toBe('a');
  });

  it('al destruirse se calla', () => {
    const { previa, creados } = montar();
    previa.alternar('a', 'u');
    TestBed.resetTestingModule();
    expect(creados[0].jugando).toBe(false);
  });
});
