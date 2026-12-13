import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { API_JUEGO, ApiJuego, Sesion } from '../../core/api-juego';

describe('Portada: entrar con código (R-SAL-05)', () => {
  beforeEach(() => sessionStorage.clear());

  async function abrir(url: string, entrarConCodigo: ApiJuego['entrarConCodigo']) {
    const api: Partial<ApiJuego> = { entrarConCodigo, partidaActual: async () => null };
    TestBed.configureTestingModule({
      providers: [provideRouter(routes, withComponentInputBinding()), { provide: API_JUEGO, useValue: api }],
    });
    const h = await RouterTestingHarness.create(url);
    const raiz = () => h.routeNativeElement!;
    return {
      h,
      raiz,
      escribir(texto: string) {
        const campo = raiz().querySelector('input')!;
        campo.value = texto;
        campo.dispatchEvent(new Event('input'));
        raiz().querySelector<HTMLButtonElement>('button[type=submit]')!.click();
        h.detectChanges();
      },
    };
  }

  it('limpia lo escrito, entra y lleva a la pantalla de su rol', async () => {
    const entrar = vi.fn(async () => ({ rol: 'Presentador' as const }));
    const p = await abrir('/', entrar);

    p.escribir('k7q-m4p');

    expect(entrar).toHaveBeenCalledWith('K7QM4P');
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe('/presentador'));
    expect(TestBed.inject(Sesion).tiene('Presentador')).toBe(true);
    expect(TestBed.inject(Sesion).tiene('Staff')).toBe(false);
  });

  it('dice que el código no existe y se queda en la portada', async () => {
    const p = await abrir('/', async () => 'incorrecto');

    p.escribir('ZZZZZZ');

    await vi.waitFor(() => {
      p.h.detectChanges();
      expect(p.raiz().querySelector('[role=alert]')?.textContent).toContain('no existe');
    });
    expect(TestBed.inject(Router).url).toBe('/');
  });

  it('con un código incompleto no llama al servidor', async () => {
    const entrar = vi.fn(async () => 'incorrecto' as const);
    const p = await abrir('/', entrar);

    p.escribir('K7Q');

    expect(entrar).not.toHaveBeenCalled();
    expect(p.raiz().querySelector('[role=alert]')?.textContent).toContain('6');
  });

  it('el enlace /c/<código> entra solo', async () => {
    const entrar = vi.fn(async () => ({ rol: 'Staff' as const }));
    await abrir('/c/K7QM4P', entrar);

    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe('/staff'));
    expect(entrar).toHaveBeenCalledWith('K7QM4P');
  });
});
