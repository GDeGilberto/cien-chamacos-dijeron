import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TEXTOS } from '../../core/textos';
import { EstadoPantalla } from './estado-pantalla';

describe('EstadoPantalla (R-SAL-11)', () => {
  it('R_SAL_11: si la pantalla se perdió, el icono lleva a conectarla', async () => {
    TestBed.configureTestingModule({ imports: [EstadoPantalla], providers: [provideRouter([])] });
    const f = TestBed.createComponent(EstadoPantalla);
    f.componentRef.setInput('estado', 'perdida');
    f.detectChanges();
    await f.whenStable();
    const enlace = (f.nativeElement as HTMLElement).querySelector('a')!;
    expect(enlace.getAttribute('href')).toBe('/conectar');
    expect(enlace.getAttribute('aria-label')).toBe(TEXTOS.pantallaStaff.perdida);
  });
});
