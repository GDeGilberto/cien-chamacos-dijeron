import { TestBed } from '@angular/core/testing';
import { fabricaFalsa } from '../../core/audio-falso.testing';
import { PistaMusica } from '../../core/contratos';
import { API_MUSICA, ApiMusica, MUSICA_POR_DEFECTO } from '../../core/musica';
import { ErrorApi } from '../../core/preguntas';
import { catalogoDeEjemplo } from '../../core/simulador/musica-simulada';
import { TEXTOS } from '../../core/textos';
import { FABRICA_AUDIO } from '../../core/vista-previa';
import { SelectorMusica } from './selector-musica';

const t = TEXTOS.musica;

async function montar(descargar?: ApiMusica['descargar']) {
  const pistas = catalogoDeEjemplo();
  const api: ApiMusica = {
    listar: async () => pistas.map((p) => ({ ...p })),
    descargar: descargar ?? (async (id) => ({ ...pistas.find((p) => p.id === id)!, descargada: true })),
    borrar: async () => undefined,
  };
  const audio = fabricaFalsa();
  TestBed.configureTestingModule({ imports: [SelectorMusica], providers: [{ provide: API_MUSICA, useValue: api }, { provide: FABRICA_AUDIO, useValue: audio.fabrica }] });
  const f = TestBed.createComponent(SelectorMusica);
  f.detectChanges();
  await f.whenStable();
    await new Promise((r) => setTimeout(r, 0));
  f.detectChanges();
  const el = f.nativeElement as HTMLElement;
  const boton = (texto: string, dentro: ParentNode = el) =>
    [...dentro.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').includes(texto)) as HTMLButtonElement;
  const cancion = (titulo: string) => [...el.querySelectorAll('li.cancion')].find((li) => li.textContent?.includes(titulo)) as HTMLElement;
  const ciclo = async () => {
    f.detectChanges();
    await f.whenStable();
    await new Promise((r) => setTimeout(r, 0));
    f.detectChanges();
  };
  return { f, el, boton, cancion, ciclo, audio, ids: () => f.componentInstance.musica() };
}

describe('SelectorMusica', () => {
  it('muestra la de por defecto como incluida en el juego', async () => {
    const { el, ids } = await montar();
    expect(ids()).toBe(MUSICA_POR_DEFECTO);
    expect(el.textContent).toContain('Deck the Halls');
    expect(el.textContent).toContain('Dizzy Crow · Navideno · 1:58');
    expect(el.textContent).toContain(t.incluida);
  });

  it('Cambiar abre la hoja con la explicación, los filtros y las canciones', async () => {
    const { el, boton, ciclo } = await montar();
    boton(t.cambiar).click();
    await ciclo();
    expect(el.querySelector('[role="dialog"]')).not.toBeNull();
    expect(el.textContent).toContain('Escuchar usa el internet de tu teléfono');
    expect(el.querySelectorAll('li.cancion').length).toBe(9);
    expect(boton('Descargar Nivel uno')).toBeDefined();
  });

  it('filtra por temática', async () => {
    const { el, boton, ciclo } = await montar();
    boton(t.cambiar).click();
    await ciclo();
    boton('Retro 8-bit').click();
    await ciclo();
    expect(el.querySelectorAll('li.cancion').length).toBe(1);
    expect(boton('Retro 8-bit').getAttribute('aria-pressed')).toBe('true');
    boton(t.todas).click();
    await ciclo();
    expect(el.querySelectorAll('li.cancion').length).toBe(9);
  });

  it('solo se puede elegir una descargada; al elegirla se cierra y queda como la de la partida', async () => {
    const { el, boton, cancion, ciclo, ids } = await montar();
    boton(t.cambiar).click();
    await ciclo();
    expect(boton(t.elegir + ' Ganar el premio')).toBeUndefined();
    boton(t.elegir + ' Jingle Bells (piano)').click();
    await ciclo();
    expect(ids()).toBe('jingle-bells-piano');
    expect(el.querySelector('[role="dialog"]')).toBeNull();
    expect(el.textContent).toContain('Jingle Bells (piano)');
    expect(el.textContent).toContain(t.enServidor);
    expect(cancion('x')).toBeUndefined();
  });

  it('descargar: pasa por "Descargando…" y queda en el servidor con su botón Elegir', async () => {
    let soltar!: () => void;
    const { el, boton, cancion, ciclo } = await montar(
      (id) =>
        new Promise<PistaMusica>((ok) => {
          soltar = () => ok({ ...catalogoDeEjemplo().find((p) => p.id === id)!, descargada: true });
        }),
    );
    boton(t.cambiar).click();
    await ciclo();
    boton('Descargar Ganar el premio').click();
    await ciclo();
    expect(cancion('Ganar el premio').textContent).toContain(t.descargando);
    expect(cancion('Ganar el premio').querySelector('[role="progressbar"]')).not.toBeNull();
    expect(el.querySelector('[role="status"]')!.textContent).toContain('Ganar el premio');
    soltar();
    await ciclo();
    expect(cancion('Ganar el premio').textContent).toContain(t.enServidor);
    expect(boton(t.elegir + ' Ganar el premio')).toBeDefined();
  });

  it('si la descarga falla muestra el motivo en rojo y deja Reintentar', async () => {
    const { boton, cancion, ciclo } = await montar(async () => {
      throw new ErrorApi(502, 'La fuente original no respondió');
    });
    boton(t.cambiar).click();
    await ciclo();
    boton('Descargar Nivel uno').click();
    await ciclo();
    const c = cancion('Nivel uno');
    expect(c.querySelector('[role="alert"]')!.textContent).toContain('No se pudo descargar: La fuente original no respondió');
    expect(boton(t.reintentar + ' Nivel uno')).toBeDefined();
  });

  it('avisa de la voz no verificada', async () => {
    const { cancion, boton, ciclo } = await montar();
    boton(t.cambiar).click();
    await ciclo();
    expect(cancion('Fiesta en el patio').textContent).toContain('puede traer voz (no verificada)');
    expect(cancion('Nivel uno').textContent).not.toContain('voz');
  });

  it('la vista previa usa la url de la fuente, suena una a la vez y avisa si falla', async () => {
    const { boton, cancion, ciclo, audio } = await montar();
    boton(t.cambiar).click();
    await ciclo();
    boton(t.escuchar + ' Nivel uno').click();
    expect(audio.creados[0].src).toContain('opengameart.org');
    boton(t.escuchar + ' Cuenta regresiva').click();
    await ciclo();
    expect(audio.creados[0].jugando).toBe(false);
    expect(audio.creados[1].jugando).toBe(true);
    audio.creados[1].emitir('error');
    await ciclo();
    expect(cancion('Cuenta regresiva').querySelector('[role="alert"]')!.textContent).toContain(t.errorVistaPrevia);
  });

  it('al cerrar la hoja se detiene la vista previa', async () => {
    const { el, boton, ciclo, audio } = await montar();
    boton(t.cambiar).click();
    await ciclo();
    boton(t.escuchar + ' Nivel uno').click();
    (el.querySelector('.cerrar') as HTMLButtonElement).click();
    await ciclo();
    expect(audio.creados[0].jugando).toBe(false);
  });

  it('si no carga el catálogo lo dice y deja reintentar', async () => {
    let falla = true;
    const api: ApiMusica = { listar: async () => (falla ? Promise.reject(new Error('x')) : catalogoDeEjemplo()), descargar: async () => catalogoDeEjemplo()[0], borrar: async () => undefined };
    TestBed.configureTestingModule({ imports: [SelectorMusica], providers: [{ provide: API_MUSICA, useValue: api }] });
    const f = TestBed.createComponent(SelectorMusica);
    f.detectChanges();
    await f.whenStable();
    await new Promise((r) => setTimeout(r, 0));
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('[role="alert"]')!.textContent).toContain(t.errorCatalogo);
    falla = false;
    (el.querySelector('.enlace-boton') as HTMLButtonElement).click();
    await f.whenStable();
    await new Promise((r) => setTimeout(r, 0));
    f.detectChanges();
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(el.textContent).toContain('Dizzy Crow');
  });
});
