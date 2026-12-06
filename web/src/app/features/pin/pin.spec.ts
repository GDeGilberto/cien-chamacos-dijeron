import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { API_JUEGO, ApiJuego, ResultadoPin } from '../../core/api-juego';
import { TEXTOS } from '../../core/textos';
import { PantallaPin } from './pin';

function montar(resultado: ResultadoPin) {
  const entradas: string[] = [];
  const api: Partial<ApiJuego> = {
    entrar: async (_rol, pin) => {
      entradas.push(pin);
      return resultado;
    },
  };
  TestBed.configureTestingModule({
    imports: [PantallaPin],
    providers: [provideRouter([]), { provide: API_JUEGO, useValue: api }],
  });
  const router = TestBed.inject(Router);
  const navegar = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
  const f = TestBed.createComponent(PantallaPin);
  f.componentRef.setInput('rol', 'Staff');
  f.detectChanges();
  const el = f.nativeElement as HTMLElement;
  const tecla = (d: string) => [...el.querySelectorAll<HTMLButtonElement>('.tecla')].find((b) => b.textContent?.trim() === d)!.click();
  return { f, el, tecla, entradas, navegar };
}

describe('PantallaPin', () => {
  beforeEach(() => sessionStorage.clear());

  it('pone el foco en la pantalla al entrar (se puede teclear de inmediato)', () => {
    const { el } = montar('ok');
    expect(document.activeElement).toBe(el.querySelector('main'));
  });

  it('con 4 dígitos entra y va a /staff', async () => {
    const { f, tecla, entradas, navegar } = montar('ok');
    for (const d of '1234') tecla(d);
    await f.whenStable();
    expect(entradas).toEqual(['1234']);
    expect(navegar).toHaveBeenCalledWith('/staff', { onSameUrlNavigation: 'reload' });
    expect(sessionStorage.getItem('cc_sesion_Staff')).toBe('1');
  });

  it('PIN incorrecto: avisa y borra los dígitos', async () => {
    const { f, el, tecla, navegar } = montar('incorrecto');
    for (const d of '9999') tecla(d);
    await f.whenStable();
    f.detectChanges();
    expect(el.textContent).toContain(TEXTOS.pin.incorrecto);
    expect(el.querySelectorAll('.casilla.llena')).toHaveLength(0);
    expect(navegar).not.toHaveBeenCalled();
  });

  it('también acepta el teclado físico', async () => {
    const { f, el, entradas } = montar('ok');
    const main = el.querySelector('main')!;
    for (const key of '4321') main.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    await f.whenStable();
    expect(entradas).toEqual(['4321']);
  });
});
