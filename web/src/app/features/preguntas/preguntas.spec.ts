import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { API_JUEGO, Sesion } from '../../core/api-juego';
import { ErrorApi } from '../../core/preguntas';
import { ApiSimulada } from '../../core/simulador/api-simulada';
import { SimuladorJuego } from '../../core/simulador/simulador';
import { TEXTOS } from '../../core/textos';
import { MANTENER_MS } from '../../shared/ui/boton-mantener';
import { PantallaPreguntas } from './preguntas';

const t = TEXTOS.preguntas;

async function montar(api = new ApiSimulada(new SimuladorJuego())) {
  TestBed.configureTestingModule({ imports: [PantallaPreguntas], providers: [provideRouter([]), { provide: API_JUEGO, useValue: api }] });
  const f = TestBed.createComponent(PantallaPreguntas);
  f.detectChanges();
  await f.whenStable();
  f.detectChanges();
  const el = f.nativeElement as HTMLElement;
  const estable = async () => {
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
  };
  const escribir = async (selector: string, valor: string) => {
    const c = el.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(selector)!;
    c.value = valor;
    c.dispatchEvent(new Event(c instanceof HTMLSelectElement ? 'change' : 'input'));
    await estable();
  };
  const boton = (texto: string) => [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === texto)!;
  const tocar = async (texto: string) => {
    boton(texto).dispatchEvent(new MouseEvent('click', { detail: 0, bubbles: true }));
    await estable();
  };
  const items = () => [...el.querySelectorAll<HTMLElement>('.item')].map((i) => i.dataset['id']);
  return { f, el, api, estable, escribir, boton, tocar, items };
}

describe('PantallaPreguntas (D-40)', () => {
  it('lista las preguntas con su total y explica cuándo aplican los cambios', async () => {
    const { el, items } = await montar();
    expect(items()).toHaveLength(8);
    expect(el.querySelector('[data-testid="total"]')!.textContent).toContain('8 preguntas');
    expect(el.textContent).toContain(t.aviso);
    expect(el.querySelector('[data-testid="pocas"]')).toBeNull(); // 8 alcanzan
  });

  it('el buscador y el filtro por categoría acotan la lista', async () => {
    const { el, items, escribir } = await montar();
    await escribir('#buscar', 'pinata');
    expect(items()).toEqual(['P4']);
    expect(el.textContent).toContain(t.filtrado(1, 8));
    await escribir('#buscar', '');
    await escribir('#filtro-categoria', 'NAVIDAD');
    expect(items()).toEqual(['P2', 'P7', 'P8']);
    await escribir('#buscar', 'zzzz');
    expect(el.textContent).toContain(t.sinResultados);
  });

  it('avisa de forma visible si hay menos de 8 preguntas', async () => {
    const api = new ApiSimulada(new SimuladorJuego());
    await api.eliminarPregunta('P8');
    const { el } = await montar(api);
    expect(el.querySelector('[data-testid="pocas"]')!.textContent).toContain('Solo hay 7');
  });

  it('agrega una pregunta con validación en vivo y la ve en la lista', async () => {
    const { el, escribir, tocar, items, api } = await montar();
    await tocar(t.agregar);
    await tocar(t.guardar); // vacía: no guarda y muestra los motivos
    expect(el.textContent).toContain('Falta la categoría');
    expect(el.textContent).toContain('Falta la pregunta');
    expect(await api.preguntas().then((l) => l.total)).toBe(8);

    await escribir('#ed-categoria', 'Posada');
    await escribir('#ed-pregunta', 'Nombra algo nuevo');
    await escribir('#ed-r-texto-0', 'Uno');
    await escribir('#ed-r-puntos-0', '30');
    await escribir('#ed-r-texto-1', 'Dos');
    await escribir('#ed-r-puntos-1', '30'); // repetido
    expect(el.textContent).toContain('no pueden repetirse');
    await escribir('#ed-r-puntos-1', '2,5');
    expect(el.textContent).toContain('Los puntos deben ser un entero positivo');
    await escribir('#ed-r-puntos-1', '20');
    await escribir('#ed-r-texto-2', 'Tres');
    await escribir('#ed-r-puntos-2', '10');
    expect(el.textContent).not.toContain('no pueden repetirse');

    await tocar(t.guardar);
    await vi.waitFor(() => expect(items()).toHaveLength(9));
    expect(el.textContent).toContain(t.guardada('P9'));
    expect(el.textContent).toContain('Nombra algo nuevo');
  });

  it('el editor añade y quita filas entre 3 y 8, y ordena de mayor a menor', async () => {
    const { el, escribir, tocar } = await montar();
    await tocar(t.agregar);
    const filas = () => el.querySelectorAll('.fila').length;
    expect(filas()).toBe(4);
    await tocar('+ ' + t.agregarFila);
    await tocar('+ ' + t.agregarFila);
    await tocar('+ ' + t.agregarFila);
    await tocar('+ ' + t.agregarFila);
    expect(filas()).toBe(8);
    expect(boton8(el)).toBe(true); // el botón de agregar queda deshabilitado
    for (let i = 0; i < 6; i++) el.querySelector<HTMLButtonElement>('.quitar')!.click();
    await escribir('#ed-categoria', 'x');
    expect(filas()).toBe(3);
    expect([...el.querySelectorAll<HTMLButtonElement>('.quitar')].every((b) => b.disabled)).toBe(true);

    await escribir('#ed-r-texto-0', 'Poco');
    await escribir('#ed-r-puntos-0', '5');
    await escribir('#ed-r-texto-1', 'Mucho');
    await escribir('#ed-r-puntos-1', '50');
    await tocar(t.ordenar);
    expect(el.querySelector<HTMLInputElement>('#ed-r-texto-0')!.value).toBe('Mucho');
  });

  it('edita una pregunta existente', async () => {
    const { el, escribir, tocar, items } = await montar();
    el.querySelector<HTMLButtonElement>('[data-id="P4"]')!.click();
    await vi.waitFor(() => expect(el.querySelector('#ed-pregunta')).not.toBeNull());
    expect(el.querySelector<HTMLInputElement>('#ed-r-texto-0')!.value).toBe('PIÑATA');
    await escribir('#ed-pregunta', 'Nombra algo que se rompe');
    await tocar(t.guardar);
    await vi.waitFor(() => expect(items()).toHaveLength(8));
    expect(el.textContent).toContain('Nombra algo que se rompe');
    expect(el.textContent).toContain(t.guardada('P4'));
  });

  describe('eliminar', () => {
    beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
    afterEach(() => vi.useRealTimers());

    it('pide mantener pulsado y no elimina con un toque', async () => {
      const { el, tocar, items } = await montar();
      el.querySelector<HTMLButtonElement>('[data-id="P8"]')!.click();
      await vi.waitFor(() => expect(el.querySelector('#ed-pregunta')).not.toBeNull());
      await tocar(t.eliminar);
      expect(el.textContent).toContain(t.eliminarTitulo);
      const mantener = el.querySelector('app-boton-mantener button')!;
      mantener.dispatchEvent(new MouseEvent('pointerdown', { button: 0, bubbles: true }));
      vi.advanceTimersByTime(MANTENER_MS - 100);
      mantener.dispatchEvent(new MouseEvent('pointerup', { button: 0, bubbles: true }));
      vi.advanceTimersByTime(1000);
      expect(el.textContent).toContain(t.eliminarTitulo); // sigue ahí
      expect(items()).toEqual([]); // el editor sigue abierto
    });

    it('al mantener pulsado elimina, avisa y avisa de que quedan menos de 8', async () => {
      const { el, tocar, items, f } = await montar();
      el.querySelector<HTMLButtonElement>('[data-id="P8"]')!.click();
      f.detectChanges();
      await tocar(t.eliminar);
      const mantener = el.querySelector('app-boton-mantener button')!;
      mantener.dispatchEvent(new MouseEvent('pointerdown', { button: 0, bubbles: true }));
      vi.advanceTimersByTime(MANTENER_MS);
      vi.useRealTimers();
      await vi.waitFor(() => {
        f.detectChanges();
        expect(items()).toHaveLength(7);
      });
      expect(el.textContent).toContain(t.eliminada('P8'));
      expect(el.querySelector('[data-testid="pocas"]')).not.toBeNull();
    });
  });

  it('si el servidor rechaza con 401 olvida la sesión y vuelve al PIN', async () => {
    const api = new ApiSimulada(new SimuladorJuego());
    api.preguntas = async () => {
      throw new ErrorApi(401, '');
    };
    sessionStorage.setItem('cc_sesion_Staff', '1');
    TestBed.configureTestingModule({ imports: [PantallaPreguntas], providers: [provideRouter([]), { provide: API_JUEGO, useValue: api }] });
    const ir = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const f = TestBed.createComponent(PantallaPreguntas);
    f.detectChanges();
    await vi.waitFor(() => expect(ir).toHaveBeenCalledWith('/staff/preguntas', { onSameUrlNavigation: 'reload' }));
    expect(TestBed.inject(Sesion).tiene('Staff')).toBe(false);
  });

  it('un fallo de red al cargar ofrece reintentar', async () => {
    const api = new ApiSimulada(new SimuladorJuego());
    let falla = true;
    const original = api.preguntas.bind(api);
    api.preguntas = async () => {
      if (falla) throw new ErrorApi(0, '');
      return original();
    };
    const { el, tocar, items } = await montar(api);
    expect(el.textContent).toContain(t.errorCargar);
    falla = false;
    await tocar(t.reintentar);
    await vi.waitFor(() => expect(items()).toHaveLength(8));
  });

  describe('orden manual y revolver (D-42)', () => {
    const subir = (el: HTMLElement, id: string) => el.querySelector<HTMLButtonElement>(`[data-mover="subir"][data-pregunta="${id}"]`)!;
    const bajar = (el: HTMLElement, id: string) => el.querySelector<HTMLButtonElement>(`[data-mover="bajar"][data-pregunta="${id}"]`)!;
    const posiciones = (el: HTMLElement) => [...el.querySelectorAll('[data-testid="posicion"]')].map((x) => x.textContent?.trim());
    const clic = async (b: HTMLButtonElement, estable: () => Promise<void>) => {
      b.dispatchEvent(new MouseEvent('click', { detail: 0, bubbles: true }));
      await estable();
    };

    it('cada fila trae su asa, su número de posición y los botones subir y bajar', async () => {
      const { el, items } = await montar();
      expect(el.querySelectorAll('.asa')).toHaveLength(8);
      expect(posiciones(el)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
      expect(subir(el, items()[0]!).disabled).toBe(true); // la primera no sube
      expect(bajar(el, items()[7]!).disabled).toBe(true); // la última no baja
      expect(el.querySelector('[data-testid="ayuda-orden"]')!.textContent).toContain(t.ordenAyuda);
    });

    it('subir y bajar cambian el orden, lo guardan en el servidor y avisan a los lectores de pantalla', async () => {
      const { el, api, items, estable } = await montar();
      await clic(bajar(el, 'P1'), estable);
      await vi.waitFor(() => expect(items().slice(0, 2)).toEqual(['P2', 'P1']));
      expect((await api.preguntas()).preguntas.slice(0, 2).map((p) => p.id)).toEqual(['P2', 'P1']);
      expect(el.querySelector('[data-testid="anuncio"]')!.textContent).toContain(t.movida('P1', 2, 8));
      await clic(subir(el, 'P1'), estable);
      await vi.waitFor(() => expect(items().slice(0, 2)).toEqual(['P1', 'P2']));
    });

    it('con un filtro no se puede ordenar y avisa "Quita el filtro para ordenar"', async () => {
      const { el, escribir } = await montar();
      await escribir('#filtro-categoria', 'NAVIDAD');
      expect(el.querySelector('[data-testid="ayuda-orden"]')!.textContent).toContain('Quita el filtro para ordenar');
      expect([...el.querySelectorAll<HTMLButtonElement>('.asa, .flecha')].every((b) => b.disabled)).toBe(true);
      expect(posiciones(el)).toEqual(['2', '7', '8']); // sigue mostrando la posición real
      await escribir('#filtro-categoria', '');
      expect([...el.querySelectorAll<HTMLButtonElement>('.asa')].every((b) => !b.disabled)).toBe(true);
    });

    it('si el servidor rechaza el orden vuelve a como estaba y lo dice', async () => {
      const api = new ApiSimulada(new SimuladorJuego());
      api.ordenarPreguntas = async () => {
        throw new ErrorApi(500, '');
      };
      const { el, items, estable } = await montar(api);
      const antes = items();
      await clic(bajar(el, 'P1'), estable);
      await vi.waitFor(() => expect(el.textContent).toContain(t.errorOrden));
      expect(items()).toEqual(antes);
    });

    it('un 409 recarga la lista y avisa que el banco cambió', async () => {
      const api = new ApiSimulada(new SimuladorJuego());
      api.ordenarPreguntas = async () => {
        throw new ErrorApi(409, '');
      };
      const { el, estable } = await montar(api);
      await clic(bajar(el, 'P1'), estable);
      await vi.waitFor(() => expect(el.textContent).toContain(t.ordenDesactualizado));
    });

    it('arrastrar el asa mueve la fila y guarda el orden al soltar; Esc cancela', async () => {
      const { el, api, items, estable } = await montar();
      const filas = () => [...el.querySelectorAll<HTMLElement>('li[data-fila]')];
      // jsdom no calcula layout: cada fila mide 100 px y se apila según su lugar actual.
      const simular = () => filas().forEach((li, i) => (li.getBoundingClientRect = () => ({ top: i * 100, height: 100 }) as DOMRect));
      const evento = (tipo: string, y: number) => new MouseEvent(tipo, { clientY: y, button: 0, bubbles: true });

      simular();
      const asa = el.querySelector<HTMLElement>('[data-asa="P1"]')!;
      asa.dispatchEvent(evento('pointerdown', 50));
      asa.dispatchEvent(evento('pointermove', 230)); // sobre la 3.ª fila
      simular();
      expect(items().slice(0, 3)).toEqual(['P2', 'P3', 'P1']);
      asa.dispatchEvent(evento('pointerup', 230));
      await estable();
      await vi.waitFor(async () => expect((await api.preguntas()).preguntas.slice(0, 3).map((p) => p.id)).toEqual(['P2', 'P3', 'P1']));

      simular();
      const otra = el.querySelector<HTMLElement>('[data-asa="P4"]')!;
      otra.dispatchEvent(evento('pointerdown', 350));
      otra.dispatchEvent(evento('pointermove', 20));
      simular();
      expect(items()[0]).toBe('P4');
      otra.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await estable();
      expect(items().slice(0, 4)).toEqual(['P2', 'P3', 'P1', 'P4']);
    });

    it('el teclado en el asa (flechas) también ordena', async () => {
      const { el, items, estable } = await montar();
      el.querySelector<HTMLElement>('[data-asa="P2"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
      await estable();
      await vi.waitFor(() => expect(items().slice(0, 2)).toEqual(['P2', 'P1']));
    });

    it('REVOLVER pide confirmación, no cambia nada al cancelar y avisa "Preguntas revueltas" al confirmar', async () => {
      const { el, api, items, tocar } = await montar();
      const antes = items();
      await tocar(t.revolver);
      expect(el.querySelector('[data-testid="confirmar-revolver"]')).not.toBeNull();
      await tocar(t.noRevolver);
      expect(el.querySelector('[data-testid="confirmar-revolver"]')).toBeNull();
      expect((await api.preguntas()).preguntas.map((p) => p.id)).toEqual(antes);

      await tocar(t.revolver);
      await tocar(t.confirmarRevolver);
      await vi.waitFor(() => expect(el.textContent).toContain('Preguntas revueltas'));
      expect(items()).not.toEqual(antes);
      expect([...items()].sort()).toEqual([...antes].sort());
      expect(el.querySelector('[data-testid="confirmar-revolver"]')).toBeNull();
    });

    it('con un filtro activo REVOLVER queda deshabilitado', async () => {
      const { el, escribir, boton } = await montar();
      expect(boton(t.revolver).disabled).toBe(false);
      await escribir('#filtro-categoria', 'NAVIDAD');
      expect(boton(t.revolver).disabled).toBe(true);
      expect(el.querySelector('[data-testid="ayuda-orden"]')!.textContent).toContain('Quita el filtro para ordenar');
    });

    it('si revolver falla lo dice y el orden no cambia', async () => {
      const api = new ApiSimulada(new SimuladorJuego());
      api.revolverPreguntas = async () => {
        throw new ErrorApi(500, '');
      };
      const { el, items, tocar } = await montar(api);
      const antes = items();
      await tocar(t.revolver);
      await tocar(t.confirmarRevolver);
      await vi.waitFor(() => expect(el.textContent).toContain(t.errorRevolver));
      expect(items()).toEqual(antes);
    });
  });
});

function boton8(el: HTMLElement): boolean {
  return [...el.querySelectorAll<HTMLButtonElement>('.enlace')].find((b) => b.textContent?.includes(t.agregarFila))!.disabled;
}
