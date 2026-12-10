import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { API_JUEGO, ApiJuego } from '../../core/api-juego';
import { PartidaNueva } from '../../core/contratos';
import { API_MUSICA } from '../../core/musica';
import { MusicaSimulada } from '../../core/simulador/musica-simulada';
import { TEXTOS } from '../../core/textos';
import { CrearPartida, integrantesDe } from './crear-partida';

async function montar(falla = false) {
  const creadas: PartidaNueva[] = [];
  const api: Partial<ApiJuego> = {
    crearPartida: async (nueva) => {
      if (falla) throw new Error('400');
      creadas.push(nueva);
      return 'p9';
    },
  };
  TestBed.configureTestingModule({ imports: [CrearPartida], providers: [provideRouter([]), { provide: API_JUEGO, useValue: api }, { provide: API_MUSICA, useValue: new MusicaSimulada({ listarMs: 0 }) }] });
  const f = TestBed.createComponent(CrearPartida);
  const ids: string[] = [];
  f.componentInstance.creada.subscribe((id) => ids.push(id));
  f.detectChanges();
  await f.whenStable(); // ngModel escribe su valor inicial en una microtarea
  const el = f.nativeElement as HTMLElement;
  // `name` lo consume ngModel (no llega al DOM): se ubican por orden.
  const escribir = (selector: string, valor: string) => {
    const [tipo, n] = selector.split(':');
    const campo = el.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(tipo)[Number(n)];
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
  };
  const crear = () =>
    [...el.querySelectorAll('app-boton-staff button')]
      .find((b) => b.textContent?.includes(TEXTOS.staff.crearPartida))!
      .dispatchEvent(new MouseEvent('click', { detail: 0, bubbles: true }));
  return { f, el, escribir, crear, creadas, ids };
}

describe('CrearPartida', () => {
  it('separa integrantes por renglón o coma', () => {
    expect(integrantesDe('Luis\nAna, Beto\n\n ')).toEqual(['Luis', 'Ana', 'Beto']);
  });

  it('ofrece un enlace claro a la pantalla de preguntas (D-40)', async () => {
    const { el } = await montar();
    const enlace = el.querySelector('a.enlace')!;
    expect(enlace.textContent).toContain(TEXTOS.staff.preguntasEnlace);
    expect(enlace.getAttribute('href')).toBe('/staff/preguntas');
  });

  it('sin nombres de equipo el botón está deshabilitado', async () => {
    const { el } = await montar();
    const boton = [...el.querySelectorAll('app-boton-staff button')].find((b) => b.textContent?.includes(TEXTOS.staff.crearPartida));
    expect((boton as HTMLButtonElement).disabled).toBe(true);
  });

  it('los integrantes son opcionales: con solo los nombres se puede crear', async () => {
    const { f, el, escribir, crear, creadas } = await montar();
    escribir('input:0', 'Los Tamaleros');
    escribir('input:1', 'Las Pozoleras');
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
    const boton = [...el.querySelectorAll('app-boton-staff button')].find((b) => b.textContent?.includes(TEXTOS.staff.crearPartida));
    expect((boton as HTMLButtonElement).disabled).toBe(false);
    crear();
    await f.whenStable();
    expect(creadas[0].equipoA).toEqual({ nombre: 'Los Tamaleros', integrantes: [], avatar: 'chamaco', color: 'oro' });
    expect(creadas[0].equipoB).toEqual({ nombre: 'Las Pozoleras', integrantes: [], avatar: 'bolita', color: 'naranja' });
  });

  it('manda equipos, integrantes y multiplicadores, y avisa el id creado', async () => {
    const { f, escribir, crear, creadas, ids } = await montar();
    escribir('input:0', ' Los Tamaleros ');
    escribir('textarea:0', 'Luis\nAna');
    escribir('input:1', 'Las Pozoleras');
    escribir('textarea:1', 'Carmen');
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
    crear();
    await f.whenStable();
    expect(creadas).toEqual([
      {
        equipoA: { nombre: 'Los Tamaleros', integrantes: ['Luis', 'Ana'], avatar: 'chamaco', color: 'oro' },
        equipoB: { nombre: 'Las Pozoleras', integrantes: ['Carmen'], avatar: 'bolita', color: 'naranja' },
        multiplicadores: [1, 1, 2, 3],
        ordenAleatorio: true,
      },
    ]);
    expect(ids).toEqual(['p9']);
  });

  describe('avatar y color en la hoja inferior (D-48)', () => {
    const hoja = (el: HTMLElement) => el.querySelector<HTMLElement>('[role="dialog"]');
    const toques = (el: HTMLElement) => [...el.querySelectorAll<HTMLButtonElement>('.campo .toque')];
    const opcion = (el: HTMLElement, n: number) => hoja(el)!.querySelectorAll<HTMLButtonElement>('.opcion')[n];
    const color = (el: HTMLElement, n: number) => hoja(el)!.querySelectorAll<HTMLButtonElement>('.color')[n];
    const abrir = async (f: { detectChanges: () => void; whenStable: () => Promise<unknown> }, el: HTMLElement, i: number) => {
      toques(el)[i].focus();
      toques(el)[i].click();
      f.detectChanges();
      await f.whenStable();
    };

    it('la fila de cada equipo trae cuadro de color, nombre y avatar pequeño, con la etiqueta accesible del equipo', async () => {
      const { el, escribir, f } = await montar();
      expect(el.querySelector('app-selector-apariencia')).toBeNull();
      expect(hoja(el)).toBeNull();
      expect(toques(el)).toHaveLength(4);
      expect(toques(el)[0].getAttribute('aria-label')).toBe('Cambiar color y avatar de EQUIPO 1');
      escribir('input:0', 'Los Tamaleros');
      f.detectChanges();
      expect(toques(el)[0].getAttribute('aria-label')).toBe('Cambiar color y avatar de Los Tamaleros');
      expect(toques(el)[1].getAttribute('aria-label')).toBe('Cambiar color y avatar de Los Tamaleros');
      expect(el.querySelectorAll('.campo .mini app-avatar')).toHaveLength(2);
      expect(el.querySelector('input')!.getAttribute('aria-label')).toBe('Nombre del equipo 1');
    });

    it('tocar el color o el avatar abre la hoja como diálogo modal con avatares y colores en un radiogroup', async () => {
      const { f, el } = await montar();
      for (const i of [0, 1]) {
        await abrir(f, el, i);
        const h = hoja(el)!;
        expect(h.getAttribute('aria-modal')).toBe('true');
        expect(h.getAttribute('aria-labelledby')).toBeTruthy();
        expect(h.textContent).toContain('EQUIPO 1');
        expect(h.querySelectorAll('[role="radiogroup"]')).toHaveLength(2);
        expect(h.querySelectorAll('.opcion[role="radio"]')).toHaveLength(8);
        expect(h.querySelectorAll('.color[role="radio"]')).toHaveLength(12);
        expect(h.querySelectorAll('[role="radio"][aria-checked="true"]')).toHaveLength(2);
        h.querySelector<HTMLButtonElement>('.listo')!.click();
        f.detectChanges();
        expect(hoja(el)).toBeNull();
      }
    });

    it('los cambios se aplican al instante en la fila y LISTO cierra devolviendo el foco al botón', async () => {
      const { f, el, escribir, crear, creadas } = await montar();
      escribir('input:0', 'A');
      escribir('input:1', 'B');
      await abrir(f, el, 1);
      expect(document.activeElement).not.toBe(toques(el)[1]); // el foco entró en la hoja
      expect(hoja(el)!.contains(document.activeElement)).toBe(true);

      opcion(el, 3).click(); // A: estrella
      color(el, 2).click(); // A: coral
      f.detectChanges();
      expect(toques(el)[0].querySelector<HTMLElement>('.muestra')!.style.background).toContain('rgb(255, 90, 95)');
      expect(opcion(el, 3).getAttribute('aria-checked')).toBe('true');

      hoja(el)!.querySelector<HTMLButtonElement>('.listo')!.click();
      f.detectChanges();
      await f.whenStable();
      expect(hoja(el)).toBeNull();
      expect(document.activeElement).toBe(toques(el)[1]);

      crear();
      await f.whenStable();
      expect(creadas[0].equipoA).toMatchObject({ avatar: 'estrella', color: 'coral' });
      expect(creadas[0].equipoB).toMatchObject({ avatar: 'bolita', color: 'naranja' });
    });

    it('Escape y el toque fuera cierran la hoja', async () => {
      const { f, el } = await montar();
      await abrir(f, el, 0);
      hoja(el)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      f.detectChanges();
      expect(hoja(el)).toBeNull();

      await abrir(f, el, 2);
      el.querySelector<HTMLElement>('.fondo')!.click();
      f.detectChanges();
      expect(hoja(el)).toBeNull();
    });

    it('el foco se queda atrapado dentro de la hoja con Tab y Shift+Tab', async () => {
      const { f, el } = await montar();
      await abrir(f, el, 0);
      const h = hoja(el)!;
      const listo = h.querySelector<HTMLButtonElement>('.listo')!;
      listo.focus();
      h.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
      expect(document.activeElement).not.toBe(listo);
      expect(h.contains(document.activeElement)).toBe(true);
      const primero = document.activeElement as HTMLElement;
      h.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
      expect(document.activeElement).toBe(listo);
      expect(primero).not.toBe(listo);
    });

    it('las flechas cambian de opción dentro del radiogroup saltando lo que tiene el otro equipo', async () => {
      const { f, el } = await montar();
      await abrir(f, el, 1); // A: chamaco (0); la bolita (1) es del otro equipo
      opcion(el, 0).focus();
      opcion(el, 0).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      f.detectChanges();
      expect(opcion(el, 2).getAttribute('aria-checked')).toBe('true');
      expect(document.activeElement).toBe(opcion(el, 2));
    });

    it('lo que tomó el otro equipo sale deshabilitado con aviso escrito y se libera al cambiar (D-48)', async () => {
      const { f, el, crear, escribir, creadas } = await montar();
      escribir('input:0', 'A');
      escribir('input:1', 'B');
      await abrir(f, el, 0);
      // A es chamaco/oro y B bolita/naranja: A no puede tomar la bolita ni el naranja.
      expect(opcion(el, 1).disabled).toBe(true);
      expect(color(el, 1).disabled).toBe(true);
      expect(opcion(el, 1).getAttribute('aria-label')).toBe('Bolita, ya lo tiene el otro equipo');
      expect(hoja(el)!.querySelector('.aviso')!.textContent).toContain('Bolita y naranja no están: los tiene el otro equipo');

      hoja(el)!.querySelector<HTMLButtonElement>('.listo')!.click();
      f.detectChanges();
      await abrir(f, el, 3); // B: ahora el chamaco y el oro están tomados
      expect(opcion(el, 0).disabled).toBe(true);
      expect(color(el, 0).disabled).toBe(true);
      opcion(el, 3).click(); // B: estrella
      f.detectChanges();
      hoja(el)!.querySelector<HTMLButtonElement>('.listo')!.click();
      f.detectChanges();

      await abrir(f, el, 1); // A vuelve a ver: la estrella está tomada y la bolita ya quedó libre
      expect(opcion(el, 3).disabled).toBe(true);
      expect(opcion(el, 1).disabled).toBe(false);
      expect(hoja(el)!.querySelector('.aviso')!.textContent).toContain('Estrella y naranja no están');
      hoja(el)!.querySelector<HTMLButtonElement>('.listo')!.click();
      f.detectChanges();

      crear();
      await f.whenStable();
      expect(creadas[0].equipoB).toMatchObject({ avatar: 'estrella', color: 'naranja' });
      expect(creadas[0].equipoA).toMatchObject({ avatar: 'chamaco', color: 'oro' });
    });
  });

  it('el interruptor de orden aleatorio viene activado, con su ayuda, y se puede apagar (D-43)', async () => {
    const { f, el, escribir, crear, creadas } = await montar();
    const interruptor = el.querySelector<HTMLInputElement>('#orden-aleatorio')!;
    expect(interruptor.getAttribute('role')).toBe('switch');
    expect(interruptor.checked).toBe(true);
    expect(el.querySelector('label[for="orden-aleatorio"]')!.textContent).toContain(TEXTOS.staff.ordenAleatorio);
    expect(TEXTOS.staff.ordenAleatorio).toBe('Preguntas en orden aleatorio');
    expect(el.querySelector('#orden-aleatorio-ayuda')!.textContent).toContain('Si lo apagas, salen en el orden de la lista de Preguntas');

    interruptor.checked = false;
    interruptor.dispatchEvent(new Event('change'));
    escribir('input:0', 'A');
    escribir('input:1', 'B');
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
    crear();
    await f.whenStable();
    expect(creadas[0].ordenAleatorio).toBe(false);
  });

  it('el cambio de pregunta en muerte súbita viene apagado y sin ciclos; al encenderlo manda los ciclos elegidos (D-47)', async () => {
    const { f, el, escribir, crear, creadas } = await montar();
    const interruptor = () => el.querySelector<HTMLInputElement>('#cambiar-pregunta')!;
    expect(interruptor().getAttribute('role')).toBe('switch');
    expect(interruptor().checked).toBe(false);
    expect(el.textContent).toContain(TEXTOS.staff.cambiarPreguntaApagada);
    expect(el.querySelector('.ciclos')).toBeNull();

    escribir('input:0', 'A');
    escribir('input:1', 'B');
    f.detectChanges();
    await f.whenStable();
    crear();
    await f.whenStable();
    expect(creadas[0].ciclosMuerteSubita).toBeUndefined();

    interruptor().checked = true;
    interruptor().dispatchEvent(new Event('change'));
    f.detectChanges();
    expect(el.textContent).toContain(TEXTOS.staff.cambiarPreguntaAyuda);
    const cifra = () => el.querySelector('.ciclos .cifra')!.textContent!.trim();
    expect(cifra()).toBe('2');
    el.querySelector<HTMLButtonElement>('.ciclos button[aria-label="Más ciclos"]')!.click();
    f.detectChanges();
    expect(cifra()).toBe('3');
    crear();
    await f.whenStable();
    expect(creadas[1].ciclosMuerteSubita).toBe(3);
  });

  it('si el servidor rechaza, lo dice', async () => {
    const { f, el, escribir, crear } = await montar(true);
    escribir('input:0', 'A');
    escribir('textarea:0', 'x');
    escribir('input:1', 'B');
    escribir('textarea:1', 'y');
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
    crear();
    await f.whenStable();
    f.detectChanges();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(TEXTOS.staff.errorCrear);
  });

  it('D-49: sin elegir canción no manda musica; al elegir una del servidor la manda', async () => {
    const { f, el, escribir, crear, creadas } = await montar();
    escribir('input:0', 'Los Tamaleros');
    escribir('input:1', 'Las Pozoleras');
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
    crear();
    await f.whenStable();
    expect('musica' in creadas[0]).toBe(false);

    const sel = f.debugElement.query((d) => d.name === 'app-selector-musica').componentInstance as { musica: { set(id: string): void } };
    sel.musica.set('jingle-bells-piano');
    f.detectChanges();
    crear();
    await f.whenStable();
    expect(creadas[1].musica).toBe('jingle-bells-piano');
    expect(el.querySelector('a.creditos')!.getAttribute('href')).toBe('/creditos');
  });
});
