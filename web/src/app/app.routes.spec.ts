import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, UrlTree } from '@angular/router';
import { API_CUENTAS, ApiCuentas } from './core/api-cuentas';
import { conAdmin } from './app.routes';

function guardia(admin: boolean) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: API_CUENTAS, useValue: { accesoAdmin: async () => admin } as unknown as ApiCuentas }],
  });
  return TestBed.runInInjectionContext(() => conAdmin({} as never, [] as never, {} as never));
}

describe('conAdmin (R-ADM-01)', () => {
  it('deja pasar a un admin', async () => {
    expect(await guardia(true)).toBe(true);
  });

  it('a quien fuerza la URL sin ser admin lo manda a la portada', async () => {
    const r = await guardia(false);
    expect(r).toBeInstanceOf(UrlTree);
    expect(TestBed.inject(Router).serializeUrl(r as UrlTree)).toBe('/');
  });
});
