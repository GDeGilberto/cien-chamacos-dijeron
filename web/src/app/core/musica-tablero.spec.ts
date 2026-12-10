import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AudioFalso, fabricaFalsa } from './audio-falso.testing';
import { VistaTablero } from './contratos';
import { MS_ATENUADO, MusicaTablero, VOLUMEN_ATENUADO, VOLUMEN_MUSICA } from './musica-tablero';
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
  const sonido = { listo: signal(false), silenciado: signal(false), musica: signal(true), volumen: signal(0.7), efectoGrande: signal(0) };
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

  it('se pausa con la pausa de la partida y reanuda', () => {
    const { ver, ultimo, sonido } = montar();
    sonido.listo.set(true);
    ver(vista());
    ver(vista({ pausa: true }));
    expect(ultimo()!.jugando).toBe(false);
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
});
