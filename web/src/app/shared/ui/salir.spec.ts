import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { API_JUEGO, ApiJuego, Sesion } from '../../core/api-juego';
import { TEXTOS } from '../../core/textos';
import { SALIR_VISIBLE_MS, SalirProyector } from '../../features/tablero/salir-proyector';
import { Salir } from './salir';

describe('Salir de cada pantalla (R-SAL-09)', () => {
  beforeEach(() => sessionStorage.clear());

  function preparar(salir: ApiJuego['salir'] = async () => undefined) {
    const api: Partial<ApiJuego> = { salir, partidaActual: async () => null };
    TestBed.configureTestingModule({
      providers: [provideRouter(routes, withComponentInputBinding()), { provide: API_JUEGO, useValue: api }],
    });
  }

  function montarSalir() {
    const f = TestBed.createComponent(Salir);
    f.detectChanges();
    const raiz = f.nativeElement as HTMLElement;
    const boton = (texto: string) => [...raiz.querySelectorAll('button')].find((b) => b.textContent!.includes(texto))!;
    const tocar = (texto: string) => {
      boton(texto).click();
      f.detectChanges();
    };
    return { raiz, tocar };
  }

  it('pide confirmación y «Seguir aquí» no cierra nada', () => {
    const salir = vi.fn(async () => undefined);
    preparar(salir);
    const p = montarSalir();

    p.tocar(TEXTOS.salir.boton);
    expect(p.raiz.querySelector('[role=alertdialog]')).not.toBeNull();
    p.tocar(TEXTOS.salir.seguir);

    expect(p.raiz.querySelector('[role=alertdialog]')).toBeNull();
    expect(salir).not.toHaveBeenCalled();
  });

  it('al confirmar cierra la sesión, olvida el rol y vuelve a la portada', async () => {
    const salir = vi.fn(async () => undefined);
    preparar(salir);
    sessionStorage.setItem('cc_sesion_Staff', '1');
    sessionStorage.setItem('cc_sesion_sala', '1');
    await TestBed.inject(Router).navigateByUrl('/creditos');
    const p = montarSalir();

    p.tocar(TEXTOS.salir.boton);
    p.tocar(TEXTOS.salir.si);

    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe('/'));
    expect(salir).toHaveBeenCalledOnce();
    expect(TestBed.inject(Sesion).tiene('Staff')).toBe(false);
    expect(TestBed.inject(Sesion).deSala()).toBe(false);
  });

  it('la pantalla del PIN tiene «Volver» a la portada', async () => {
    preparar();
    const h = await RouterTestingHarness.create('/staff');

    const volver = h.routeNativeElement!.querySelector<HTMLAnchorElement>('a.volver')!;

    expect(volver.textContent).toContain('Volver');
    expect(volver.getAttribute('href')).toBe('/');
  });

  it('en el proyector el botón solo aparece al haber movimiento y se oculta solo', () => {
    vi.useFakeTimers();
    preparar();
    const f = TestBed.createComponent(SalirProyector);
    f.detectChanges();
    const enlace = (f.nativeElement as HTMLElement).querySelector('a')!;
    expect(enlace.classList.contains('visible')).toBe(false);

    document.dispatchEvent(new Event('pointermove'));
    f.detectChanges();
    expect(enlace.classList.contains('visible')).toBe(true);

    vi.advanceTimersByTime(SALIR_VISIBLE_MS);
    f.detectChanges();
    expect(enlace.classList.contains('visible')).toBe(false);
    vi.useRealTimers();
  });
});
