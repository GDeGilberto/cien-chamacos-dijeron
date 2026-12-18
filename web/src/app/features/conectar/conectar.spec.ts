import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { routes } from '../../app.routes';
import { API_JUEGO, ApiJuego, Sesion } from '../../core/api-juego';
import { TEXTOS } from '../../core/textos';
import { CONSULTA_MS, PantallaVincular } from '../pantalla/pantalla';
import { PantallaConectar } from './conectar';

describe('Conectar la pantalla grande (R-SAL-10)', () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => vi.useRealTimers());

  function preparar(api: Partial<ApiJuego>) {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), { provide: API_JUEGO, useValue: { partidaActual: async () => null, ...api } }],
    });
  }

  it('la tele muestra el número, pide otro si vence y al confirmarse pasa al tablero', async () => {
    vi.useFakeTimers();
    const numeros = ['4821', '1377'];
    const respuestas = ['pendiente', 'vencido', 'listo'] as const;
    let canjes = 0;
    preparar({
      pedirVinculo: async () => ({ numero: numeros.shift()!, secreto: 's', venceEnSegundos: 300 }),
      canjearVinculo: async () => respuestas[canjes++],
    });
    sessionStorage.setItem('cc_sesion_Staff', '1');
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const f = TestBed.createComponent(PantallaVincular);
    const numero = () => (f.nativeElement as HTMLElement).querySelector('.numero')?.textContent;
    const esperar = async (ms: number) => {
      await vi.advanceTimersByTimeAsync(ms);
      f.detectChanges();
    };

    f.detectChanges();
    await esperar(0);
    expect(numero()).toBe('4821');
    await esperar(CONSULTA_MS * 3);
    expect(numero()).toBe('1377');
    await esperar(CONSULTA_MS);

    expect(navegar).toHaveBeenCalledWith(['/tablero'], expect.anything());
    expect(TestBed.inject(Sesion).tiene('Staff')).toBe(false);
  });

  function montarConectar(confirmarVinculo: ApiJuego['confirmarVinculo']) {
    preparar({ confirmarVinculo });
    const f = TestBed.createComponent(PantallaConectar);
    f.detectChanges();
    const raiz = f.nativeElement as HTMLElement;
    const teclear = (numero: string) => {
      for (const d of numero) [...raiz.querySelectorAll('button')].find((b) => b.textContent!.trim() === d)!.click();
    };
    return { f, raiz, teclear };
  }

  it('con los 4 dígitos confirma y regresa solo al árbitro, con el aviso pendiente', async () => {
    const confirmar = vi.fn(async () => 'ok' as const);
    const p = montarConectar(confirmar);
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    p.teclear('4821');

    expect(confirmar).toHaveBeenCalledWith('4821');
    await vi.waitFor(() => expect(TestBed.inject(Sesion).conectoPantalla()).toBe(true));
    await vi.waitFor(() => expect(navegar).toHaveBeenCalledWith(['/staff'], expect.objectContaining({ state: { pantallaConectada: true } })));
  });

  it('si el número no existe lo dice y deja escribir otro', async () => {
    const p = montarConectar(async () => 'noExiste');

    p.teclear('0000');

    await vi.waitFor(() => {
      p.f.detectChanges();
      expect(p.raiz.querySelector('[role=alert]')?.textContent).toContain(TEXTOS.conectar.errores.noExiste);
    });
    expect(p.raiz.querySelectorAll('.casilla.llena')).toHaveLength(0);
  });
});
