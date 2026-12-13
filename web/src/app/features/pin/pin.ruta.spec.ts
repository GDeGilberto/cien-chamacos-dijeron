import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { API_JUEGO, ApiJuego } from '../../core/api-juego';
import { routes } from '../../app.routes';

describe('PIN correcto (H-01)', () => {
  beforeEach(() => sessionStorage.clear());

  it('la misma URL /staff pasa sola del PIN a la pantalla del staff', async () => {
    const api: Partial<ApiJuego> = { entrar: async () => 'ok', partidaActual: async () => null };
    TestBed.configureTestingModule({ providers: [provideRouter(routes), { provide: API_JUEGO, useValue: api }] });
    const h = await RouterTestingHarness.create('/staff');
    expect(h.routeNativeElement?.tagName.toLowerCase()).toBe('app-pin');
    for (const d of '4242') {
      [...h.routeNativeElement!.querySelectorAll<HTMLButtonElement>('.tecla')].find((b) => b.textContent?.trim() === d)!.click();
    }
    await vi.waitFor(() => expect(TestBed.inject(Router).routerState.snapshot.root.firstChild?.title).toBe('Árbitro · Cien Chamacos'));
  });
});
