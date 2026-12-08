import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { API_JUEGO, Sesion } from '../../core/api-juego';
import { ErrorApi } from '../../core/preguntas';
import { ApiSimulada } from '../../core/simulador/api-simulada';
import { SimuladorJuego } from '../../core/simulador/simulador';
import { TEXTOS } from '../../core/textos';
import { MANTENER_MS } from '../../shared/ui/boton-mantener';
import { PLANTILLA_CSV, ENCABEZADO_CSV } from './plantilla-csv';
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
  const chip = async (categoria: string) => {
    el.querySelector<HTMLButtonElement>(`[data-categoria="${categoria}"]`)!.click();
    await estable();
  };
  const items = () => [...el.querySelectorAll<HTMLElement>('.item')].map((i) => i.dataset['id']);
  return { f, el, api, estable, escribir, boton, tocar, items, chip };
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
    const { el, items, escribir, chip } = await montar();
    await escribir('#buscar', 'pinata');
    expect(items()).toEqual(['P4']);
    expect(el.textContent).toContain(t.filtrado(1, 8));
    await escribir('#buscar', '');
    await chip('NAVIDAD');
    expect(items()).toEqual(['P2', 'P7', 'P8']);
    await escribir('#buscar', 'zzzz');
    expect(el.textContent).toContain(t.sinResultados);
  });

  it('el filtro de categorías es múltiple, cuenta las marcadas y Todas lo limpia', async () => {
    const { el, items, chip } = await montar();
    const marcadas = () => [...el.querySelectorAll<HTMLElement>('.chip[aria-pressed="true"]')].map((c) => c.dataset['categoria']);
    expect(marcadas()).toEqual(['']); // Todas
    expect(el.querySelector('[data-testid="contador-categorias"]')).toBeNull();
    await chip('NAVIDAD');
    const soloNavidad = items();
    expect(soloNavidad).toEqual(['P2', 'P7', 'P8']);
    const otra = [...el.querySelectorAll<HTMLElement>('.chip')].map((c) => c.dataset['categoria']!).find((c) => c && c !== 'NAVIDAD')!;
    await chip(otra);
    expect(marcadas()).toEqual(expect.arrayContaining(['NAVIDAD', otra]));
    expect(items().length).toBeGreaterThan(soloNavidad.length);
    expect(items()).toEqual(expect.arrayContaining(soloNavidad));
    expect(el.querySelector('[data-testid="contador-categorias"]')!.textContent).toContain(t.seleccionadas(2));
    await chip('NAVIDAD'); // desmarcar
    expect(marcadas()).toEqual([otra]);
    await chip('');
    expect(items()).toHaveLength(8);
    expect(marcadas()).toEqual(['']);
  });

  it('cada fila muestra solo el asa, la categoría y la pregunta: sin posición, id ni primera respuesta', async () => {
    const { el, api } = await montar();
    const p = (await api.preguntas()).preguntas[0];
    const fila = el.querySelector<HTMLElement>('li[data-fila]')!;
    expect(fila.textContent).toContain(p.pregunta);
    expect(fila.textContent).toContain(p.categoria);
    expect(fila.textContent).not.toContain(p.id);
    expect(fila.textContent).not.toContain(p.respuestas[0].texto);
    expect(fila.querySelector('[data-testid="posicion"], .flecha, [data-mover]')).toBeNull();
    expect(fila.querySelector('.asa')).not.toBeNull();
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
    expect(el.querySelector('app-toast')!.textContent).toContain(t.guardada('P9'));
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

  describe('Acciones (P-STF-53)', () => {
    it('agrupa importar, exportar y descargar plantilla en una hoja', async () => {
      const { el, tocar, estable } = await montar();
      expect(el.querySelector('app-acciones-preguntas')).toBeNull();
      expect([...el.querySelectorAll('button')].some((b) => b.textContent?.trim() === t.importar)).toBe(false); // ya no está suelto
      await tocar(t.acciones);
      const hoja = el.querySelector('app-acciones-preguntas')!;
      expect(hoja.textContent).toContain(t.importar);
      expect(hoja.textContent).toContain(t.exportar);
      expect(hoja.textContent).toContain(t.plantilla);
      hoja.querySelector<HTMLButtonElement>('[data-accion="importar"]')!.click();
      await estable();
      expect(el.querySelector('app-acciones-preguntas')).toBeNull();
      expect(el.querySelector('app-importar-preguntas')).not.toBeNull();
    });

    it('descargar plantilla baja el CSV de ejemplo y avisa cómo usarlo', async () => {
      const { el, tocar, estable } = await montar();
      const crear = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:plantilla');
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
      const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
      try {
        await tocar(t.acciones);
        el.querySelector<HTMLButtonElement>('[data-accion="plantilla"]')!.click();
        await estable();
        expect(clic).toHaveBeenCalledOnce();
        const blob = crear.mock.calls[0][0] as Blob;
        expect(await blob.text()).toContain(PLANTILLA_CSV);
        expect(el.textContent).toContain(t.plantillaLista);
        expect(el.querySelector('app-acciones-preguntas')).toBeNull();
      } finally {
        vi.restoreAllMocks();
      }
    });

    it('la plantilla tiene el encabezado del servidor y se importa sin errores', async () => {
      const api = new ApiSimulada(new SimuladorJuego());
      expect((await api.exportarPreguntas()).split(/\r?\n/)[0]).toBe(ENCABEZADO_CSV);
      const previa = await api.importarPreguntas(PLANTILLA_CSV, 'combinar', false);
      expect(previa.validas).toBe(2);
      expect(previa.invalidas).toBe(0);
    });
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
    const teclear = async (el: HTMLElement, id: string, key: string, estable: () => Promise<void>) => {
      el.querySelector<HTMLElement>(`[data-asa="${id}"]`)!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      await estable();
    };

    it('cada fila trae su asa y ya no hay botones subir/bajar ni número de posición', async () => {
      const { el } = await montar();
      expect(el.querySelectorAll('.asa')).toHaveLength(8);
      expect(el.querySelectorAll('.flecha, [data-mover], [data-testid="posicion"]')).toHaveLength(0);
      expect(el.querySelector('[data-testid="ayuda-orden"]')!.textContent).toContain(t.ordenAyuda);
    });

    it('las flechas del teclado en el asa cambian el orden, lo guardan, avisan a los lectores y devuelven el foco', async () => {
      const { el, api, items, estable } = await montar();
      document.body.appendChild(el);
      await teclear(el, 'P1', 'ArrowDown', estable);
      await vi.waitFor(() => expect(items().slice(0, 2)).toEqual(['P2', 'P1']));
      expect((await api.preguntas()).preguntas.slice(0, 2).map((p) => p.id)).toEqual(['P2', 'P1']);
      const texto = (await api.preguntas()).preguntas[1].pregunta;
      expect(el.querySelector('[data-testid="anuncio"]')!.textContent).toContain(t.movida(texto, 2, 8));
      expect(document.activeElement).toBe(el.querySelector('[data-asa="P1"]'));
      await teclear(el, 'P1', 'ArrowUp', estable);
      await vi.waitFor(() => expect(items().slice(0, 2)).toEqual(['P1', 'P2']));
      el.remove();
    });

    it('con un filtro se ordena dentro de lo visible y las demás conservan su lugar', async () => {
      const { el, chip, estable, items } = await montar();
      expect(items()).toEqual(['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8']);
      await chip('NAVIDAD'); // P2, P7 y P8
      expect(el.querySelector('[data-testid="ayuda-orden"]')!.textContent).toContain(t.ordenaEnCategoria('NAVIDAD'));
      expect([...el.querySelectorAll<HTMLButtonElement>('.asa')].every((b) => !b.disabled)).toBe(true);

      await teclear(el, 'P2', 'ArrowDown', estable); // P2 pasa debajo de P7
      await vi.waitFor(() => expect(items()).toEqual(['P7', 'P2', 'P8']));
      await chip('');
      expect(items()).toEqual(['P1', 'P7', 'P3', 'P4', 'P5', 'P6', 'P2', 'P8']); // solo cambiaron los lugares de P2 y P7

      await chip('NAVIDAD');
      await teclear(el, 'P8', 'ArrowUp', estable);
      await teclear(el, 'P8', 'ArrowUp', estable);
      await chip('');
      expect(items()).toEqual(['P1', 'P8', 'P3', 'P4', 'P5', 'P6', 'P7', 'P2']);
    });

    it('con una búsqueda también se ordena solo lo que coincide y la ayuda no nombra una categoría', async () => {
      const { el, escribir, items } = await montar();
      await escribir('#buscar', 'navidad');
      expect(el.querySelector('[data-testid="ayuda-orden"]')!.textContent).toContain(t.ordenaEnFiltro);
      expect(items().length).toBeGreaterThan(1);
      expect([...el.querySelectorAll<HTMLButtonElement>('.asa')].every((b) => !b.disabled)).toBe(true);
    });

    it('un filtro con una sola pregunta no ofrece ordenar', async () => {
      const { el, escribir } = await montar();
      await escribir('#buscar', 'pinata');
      expect([...el.querySelectorAll<HTMLButtonElement>('.asa')].every((b) => b.disabled)).toBe(true);
    });

    it('si el servidor rechaza el orden vuelve a como estaba y lo dice', async () => {
      const api = new ApiSimulada(new SimuladorJuego());
      api.ordenarPreguntas = async () => {
        throw new ErrorApi(500, '');
      };
      const { el, items, estable } = await montar(api);
      const antes = items();
      await teclear(el, 'P1', 'ArrowDown', estable);
      await vi.waitFor(() => expect(el.textContent).toContain(t.errorOrden));
      expect(items()).toEqual(antes);
    });

    it('un 409 recarga la lista y avisa que el banco cambió', async () => {
      const api = new ApiSimulada(new SimuladorJuego());
      api.ordenarPreguntas = async () => {
        throw new ErrorApi(409, '');
      };
      const { el, estable } = await montar(api);
      await teclear(el, 'P1', 'ArrowDown', estable);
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
      await vi.waitFor(() => expect(el.querySelector('app-toast')!.textContent).toContain('Preguntas revueltas'));
      expect(el.querySelector('app-toast')!.getAttribute('role')).toBe('status');
      expect(el.querySelector('li app-toast')).toBeNull(); // el toast no ocupa lugar en la lista
      expect(items()).not.toEqual(antes);
      expect([...items()].sort()).toEqual([...antes].sort());
      expect(el.querySelector('[data-testid="confirmar-revolver"]')).toBeNull();
    });

    it('con un filtro activo REVOLVER queda deshabilitado', async () => {
      const { el, chip, boton } = await montar();
      expect(boton(t.revolver).disabled).toBe(false);
      await chip('NAVIDAD');
      expect(boton(t.revolver).disabled).toBe(true);
      expect(el.querySelector('[data-testid="ayuda-orden"]')!.textContent).toContain(t.ordenaEnCategoria('NAVIDAD'));
    });

    it('el toast se cierra con su botón y se descarta solo', async () => {
      const { el, f, estable, tocar } = await montar();
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        await tocar(t.revolver);
        await tocar(t.confirmarRevolver);
        vi.useRealTimers();
        await vi.waitFor(() => expect(el.querySelector('app-toast')).not.toBeNull());
        el.querySelector<HTMLButtonElement>('app-toast .cerrar')!.click();
        await estable();
        expect(el.querySelector('app-toast')).toBeNull();

        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        await tocar(t.revolver);
        await tocar(t.confirmarRevolver);
        vi.useRealTimers();
        await vi.waitFor(() => expect(el.querySelector('app-toast')).not.toBeNull());
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        f.componentInstance['aviso'].set({ texto: 'otra', error: false }); // reinicia el temporizador con timers falsos
        f.detectChanges();
        await f.whenStable();
        vi.advanceTimersByTime(5100);
        f.detectChanges();
        expect(el.querySelector('app-toast')).toBeNull();
      } finally {
        vi.useRealTimers();
      }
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
