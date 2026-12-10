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

  it('cada equipo elige avatar y color; lo que toma uno queda deshabilitado para el otro y se manda al servidor (D-48)', async () => {
    const { f, el, escribir, crear, creadas } = await montar();
    escribir('input:0', 'A');
    escribir('input:1', 'B');
    const selector = (i: number) => el.querySelectorAll('app-selector-apariencia')[i] as HTMLElement;
    const opcion = (i: number, n: number) => selector(i).querySelectorAll<HTMLButtonElement>('.opcion')[n];
    const color = (i: number, n: number) => selector(i).querySelectorAll<HTMLButtonElement>('.color')[n];

    // Por defecto A es chamaco/oro y B bolita/naranja: cada uno tiene deshabilitado lo del otro.
    expect(opcion(0, 1).disabled).toBe(true);
    expect(opcion(1, 0).disabled).toBe(true);
    expect(color(0, 1).disabled).toBe(true);
    expect(color(1, 0).disabled).toBe(true);

    opcion(0, 3).click(); // A: estrella
    color(0, 2).click(); // A: coral
    f.detectChanges();
    expect(opcion(1, 3).disabled).toBe(true);
    expect(color(1, 2).disabled).toBe(true);
    expect(opcion(1, 0).disabled).toBe(false); // el chamaco quedó libre

    crear();
    await f.whenStable();
    expect(creadas[0].equipoA).toMatchObject({ avatar: 'estrella', color: 'coral' });
    expect(creadas[0].equipoB).toMatchObject({ avatar: 'bolita', color: 'naranja' });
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
