import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { API_JUEGO, EstadoDeVinculo, Sesion } from '../../core/api-juego';
import { TEXTOS } from '../../core/textos';
import { PREGUNTA_MS, RECARGAR, SIN_ARBITRO_MS, VigiaDelArbitro } from './vigia-del-arbitro';

describe('La tele y su árbitro (R-SAL-12)', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  function montar(estado: () => EstadoDeVinculo, canje: () => 'pendiente' | 'listo' = () => 'pendiente') {
    const recargar = vi.fn();
    const api = {
      estadoDeVinculo: async () => estado(),
      pedirVinculo: async () => ({ numero: '4821', secreto: 's', venceEnSegundos: 300 }),
      canjearVinculo: async () => canje(),
    };
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: API_JUEGO, useValue: api }, { provide: RECARGAR, useValue: recargar }],
    });
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const f = TestBed.createComponent(VigiaDelArbitro);
    f.detectChanges();
    const pasar = async (ms: number) => {
      await vi.advanceTimersByTimeAsync(ms);
      f.detectChanges();
    };
    const texto = () => (f.nativeElement as HTMLElement).textContent!.trim();
    return { pasar, texto, navegar, recargar };
  }

  it('si el servidor no deja ver el juego sin vincular, la tele sin vínculo va a pedir su número', async () => {
    const p = montar(() => ({ vinculada: false, arbitro: true, tableroLibre: false }));

    await p.pasar(0);

    expect(p.navegar).toHaveBeenCalledWith(['/pantalla'], expect.objectContaining({ replaceUrl: true }));
  });

  it('con el tablero libre (la posada) una tele sin vincular se queda con su juego', async () => {
    const p = montar(() => ({ vinculada: false, arbitro: true, tableroLibre: true }));

    await p.pasar(PREGUNTA_MS);

    expect(p.navegar).not.toHaveBeenCalled();
  });

  it('R_SAL_12: avisa solo tras 10 s sin árbitro y se quita cuando vuelve', async () => {
    let arbitro = false;
    const p = montar(() => ({ vinculada: true, arbitro }));

    await p.pasar(SIN_ARBITRO_MS - PREGUNTA_MS);
    expect(p.texto()).toBe('');

    await p.pasar(PREGUNTA_MS * 2);
    expect(p.texto()).toContain(TEXTOS.pantalla.esperando);

    arbitro = true;
    await p.pasar(PREGUNTA_MS);
    expect(p.texto()).toBe('');
    expect(p.navegar).not.toHaveBeenCalled();
  });

  it('R_SAL_12: mientras espera ofrece un número y, si otro árbitro lo confirma, se recarga con su juego', async () => {
    let canje: 'pendiente' | 'listo' = 'pendiente';
    const p = montar(
      () => ({ vinculada: true, arbitro: false }),
      () => canje,
    );

    await p.pasar(SIN_ARBITRO_MS + PREGUNTA_MS);
    expect(p.texto()).toContain('4821');
    expect(p.recargar).not.toHaveBeenCalled();

    canje = 'listo';
    await p.pasar(PREGUNTA_MS);
    expect(p.recargar).toHaveBeenCalledOnce();
  });

  it('R_SAL_12: si el árbitro salió, la tele vuelve a pedir número', async () => {
    let vinculada = true;
    const p = montar(() => ({ vinculada, arbitro: true }));
    await p.pasar(0);
    expect(TestBed.inject(Sesion).esPantalla()).toBe(true);

    vinculada = false;
    await p.pasar(PREGUNTA_MS);

    expect(p.navegar).toHaveBeenCalledWith(['/pantalla'], expect.objectContaining({ state: { salio: true } }));
  });

  it('R_SAL_12: un tablero que nunca se vinculó se queda donde está', async () => {
    const p = montar(() => ({ vinculada: false, arbitro: true }));

    await p.pasar(PREGUNTA_MS * 2);

    expect(p.navegar).not.toHaveBeenCalled();
  });
});
