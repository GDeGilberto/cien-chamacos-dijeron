import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AudioFalso, fabricaFalsa } from './audio-falso.testing';
import { VistaTablero } from './contratos';
import { esperaReintentoMusica, MS_ATENUADO, MusicaTablero, VOLUMEN_ATENUADO, VOLUMEN_MUSICA } from './musica-tablero';
import { ServicioSonido } from './sonido/servicio-sonido';
import { PARTIDA_EJEMPLO, SimuladorJuego } from './simulador/simulador';
import { FABRICA_AUDIO } from './vista-previa';

function vista(cambios: { musica?: string; pausa?: boolean; terminada?: boolean } = {}): VistaTablero {
  const sim = new SimuladorJuego();
  sim.crearPartida({ ...PARTIDA_EJEMPLO, musica: cambios.musica }, 'p1');
  const v = sim.vista('Tablero').payload as VistaTablero;
  sim.cerrar();
  return {
    ...v,
    comun: { ...v.comun, pausa: cambios.pausa ? 'Operativa' : null, fase: cambios.terminada ? 'Terminada' : v.comun.fase },
  };
}

function montar() {
  const { creados, fabrica } = fabricaFalsa();
  const sonido = { listo: signal(false), silenciado: signal(false), musica: signal(true), volumenMusica: signal(1), efectoGrande: signal(0) };
  TestBed.configureTestingModule({
    providers: [
      { provide: FABRICA_AUDIO, useValue: fabrica },
      { provide: ServicioSonido, useValue: sonido },
    ],
  });
  const musica = TestBed.inject(MusicaTablero);
  const ver = (v: VistaTablero | null) => {
    musica.alVer(v);
    TestBed.tick();
  };
  const ultimo = () => creados[creados.length - 1] as AudioFalso | undefined;
  return { musica, sonido, creados, ver, ultimo };
}

describe('MusicaTablero', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('precarga al recibir la vista pero no suena hasta activar el sonido', () => {
    const { ver, ultimo, sonido } = montar();
    ver(vista());
    expect(ultimo()!.preload).toBe('auto');
    expect(ultimo()!.src).toBe('/musica/deck-the-halls.opus');
    expect(ultimo()!.loop).toBe(true);
    expect(ultimo()!.volume).toBe(VOLUMEN_MUSICA);
    expect(ultimo()!.jugando).toBe(false);
    sonido.listo.set(true);
    TestBed.tick();
    expect(ultimo()!.jugando).toBe(true);
  });

  it('una canción elegida suena desde /api/musica/{id}/archivo', () => {
    const { ver, ultimo, sonido } = montar();
    sonido.listo.set(true);
    ver(vista({ musica: 'nivel-uno' }));
    expect(ultimo()!.src).toBe('/api/musica/nivel-uno/archivo');
    expect(ultimo()!.jugando).toBe(true);
  });

  it('si el archivo falla cae a la de por defecto', () => {
    const { ver, ultimo, sonido } = montar();
    sonido.listo.set(true);
    ver(vista({ musica: 'nivel-uno' }));
    ultimo()!.emitir('error');
    expect(ultimo()!.src).toBe('/musica/deck-the-halls.opus');
    expect(ultimo()!.plays).toBe(2);
  });

  it('respeta el silencio y el interruptor de música', () => {
    const { ver, ultimo, sonido } = montar();
    sonido.listo.set(true);
    ver(vista());
    expect(ultimo()!.jugando).toBe(true);
    sonido.silenciado.set(true);
    TestBed.tick();
    expect(ultimo()!.jugando).toBe(false);
    sonido.silenciado.set(false);
    sonido.musica.set(false);
    TestBed.tick();
    expect(ultimo()!.jugando).toBe(false);
    sonido.musica.set(true);
    TestBed.tick();
    expect(ultimo()!.jugando).toBe(true);
  });

  it('sigue sonando en la pausa de la partida', () => {
    const { ver, ultimo, sonido } = montar();
    sonido.listo.set(true);
    ver(vista());
    ver(vista({ pausa: true }));
    expect(ultimo()!.jugando).toBe(true);
    ver(vista());
    expect(ultimo()!.jugando).toBe(true);
  });

  it('se detiene al terminar la partida y sin vista', () => {
    const { ver, ultimo, sonido } = montar();
    sonido.listo.set(true);
    ver(vista());
    const a = ultimo()!;
    ver(vista({ terminada: true }));
    expect(a.jugando).toBe(false);
    ver(vista());
    ver(null);
    expect(ultimo()!.jugando).toBe(false);
  });

  it('baja el volumen unos segundos con un efecto grande', () => {
    const { ver, ultimo, sonido } = montar();
    sonido.listo.set(true);
    ver(vista());
    sonido.efectoGrande.update((n) => n + 1);
    TestBed.tick();
    expect(ultimo()!.volume).toBe(VOLUMEN_ATENUADO);
    vi.advanceTimersByTime(MS_ATENUADO);
    TestBed.tick();
    expect(ultimo()!.volume).toBe(VOLUMEN_MUSICA);
  });

  it('un play bloqueado por el navegador no revienta', async () => {
    const { ver, ultimo, sonido } = montar();
    ver(vista());
    ultimo()!.rechazaPlay = true;
    sonido.listo.set(true);
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(0);
    expect(ultimo()!.jugando).toBe(false);
  });

  it('D-51: el volumen es la base por la barra propia de la música, y con 0 no suena', () => {
    const { ver, ultimo, sonido } = montar();
    sonido.listo.set(true);
    ver(vista());
    expect(ultimo()!.volume).toBeCloseTo(VOLUMEN_MUSICA);

    sonido.volumenMusica.set(0.4);
    TestBed.tick();
    expect(ultimo()!.volume).toBeCloseTo(VOLUMEN_MUSICA * 0.4);

    sonido.efectoGrande.update((n) => n + 1);
    TestBed.tick();
    expect(ultimo()!.volume).toBeCloseTo(VOLUMEN_ATENUADO * 0.4);

    sonido.volumenMusica.set(0);
    TestBed.tick();
    expect(ultimo()!.jugando).toBe(false);
    sonido.volumenMusica.set(0.5);
    TestBed.tick();
    expect(ultimo()!.jugando).toBe(true);
  });

  it('D-51: un play rechazado avisa y reintenta con espera creciente hasta que suena', async () => {
    const { musica, ver, ultimo, sonido } = montar();
    ver(vista());
    ultimo()!.rechazaPlay = true;
    sonido.listo.set(true);
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(0);
    expect(musica.fallando()).toBe(true);
    expect(ultimo()!.plays).toBe(1);

    await vi.advanceTimersByTimeAsync(esperaReintentoMusica(0));
    expect(ultimo()!.plays).toBe(2);
    await vi.advanceTimersByTimeAsync(esperaReintentoMusica(1) - 1);
    expect(ultimo()!.plays).toBe(2); // el segundo intento espera más
    await vi.advanceTimersByTimeAsync(1);
    expect(ultimo()!.plays).toBe(3);

    ultimo()!.rechazaPlay = false;
    await vi.advanceTimersByTimeAsync(esperaReintentoMusica(2));
    expect(ultimo()!.jugando).toBe(true);
    expect(musica.fallando()).toBe(false);
    await vi.advanceTimersByTimeAsync(60000);
    expect(ultimo()!.plays).toBe(4); // ya suena: no sigue reintentando
  });

  it('D-51: la espera del reintento se duplica hasta 30 s', () => {
    expect([0, 1, 2, 3, 4, 5, 9].map(esperaReintentoMusica)).toEqual([2000, 4000, 8000, 16000, 30000, 30000, 30000]);
  });

  it('D-51: si falla la canción elegida cae a la de por defecto aunque su play ya hubiera sido rechazado', async () => {
    const { ver, ultimo, sonido } = montar();
    sonido.listo.set(true);
    ver(vista({ musica: 'nivel-uno' }));
    // En el navegador real el play() rechaza por el mismo fallo, y el evento error llega después.
    ultimo()!.rechazaPlay = true;
    await vi.advanceTimersByTimeAsync(0);
    ultimo()!.rechazaPlay = false;
    ultimo()!.emitir('error');
    await vi.advanceTimersByTimeAsync(0);
    expect(ultimo()!.src).toBe('/musica/deck-the-halls.opus');
    expect(ultimo()!.jugando).toBe(true);
  });

  it('D-51: si falla también la de por defecto avisa y reintenta; al recuperarse el aviso se va', async () => {
    const { musica, ver, ultimo, sonido } = montar();
    sonido.listo.set(true);
    ver(vista());
    ultimo()!.emitir('error'); // la de por defecto no carga
    expect(musica.fallando()).toBe(true);
    const antes = ultimo()!.plays;
    await vi.advanceTimersByTimeAsync(esperaReintentoMusica(0));
    expect(ultimo()!.plays).toBe(antes + 1);
    expect(ultimo()!.jugando).toBe(true);
    expect(musica.fallando()).toBe(false);
  });

  it('D-51: el aviso y los reintentos se detienen si el sonido se apaga o se silencia', async () => {
    const { musica, ver, ultimo, sonido } = montar();
    sonido.listo.set(true);
    ver(vista());
    ultimo()!.rechazaPlay = true;
    ultimo()!.emitir('error');
    await vi.advanceTimersByTimeAsync(0);
    expect(musica.fallando()).toBe(true);
    sonido.silenciado.set(true);
    TestBed.tick();
    expect(musica.fallando()).toBe(false);
    const plays = ultimo()!.plays;
    await vi.advanceTimersByTimeAsync(60000);
    expect(ultimo()!.plays).toBe(plays);
  });
});
