import { TestBed } from '@angular/core/testing';
import { API_JUEGO, ApiJuego } from '../../core/api-juego';
import { Invitar } from './invitar';

describe('Invitar (R-SAL-08)', () => {
  function montar(invitaciones: ApiJuego['invitaciones']) {
    TestBed.configureTestingModule({ imports: [Invitar], providers: [{ provide: API_JUEGO, useValue: { invitaciones } }] });
    const f = TestBed.createComponent(Invitar);
    f.detectChanges();
    return f;
  }

  it('muestra solo el código del presentador (sin «otro árbitro») y lo manda por WhatsApp', async () => {
    const f = montar(async () => ({ arbitro: 'B9HW2C', presentador: 'M3XT8R' }));
    await vi.waitFor(() => {
      f.detectChanges();
      expect(f.nativeElement.textContent).toContain('M3XT8R');
    });

    const enlaces = [...(f.nativeElement as HTMLElement).querySelectorAll('a')].map((a) => decodeURIComponent(a.href));

    expect(f.nativeElement.textContent).not.toContain('B9HW2C');
    expect(f.nativeElement.textContent).not.toContain('Otro árbitro');
    expect(enlaces).toHaveLength(1);
    expect(enlaces[0]).toContain('PRESENTADOR');
    expect(enlaces[0]).toContain('/c/M3XT8R');
  });

  it('cambiar un código pide confirmar y muestra el nuevo', async () => {
    TestBed.configureTestingModule({
      imports: [Invitar],
      providers: [
        {
          provide: API_JUEGO,
          useValue: {
            invitaciones: async () => ({ arbitro: 'B9HW2C', presentador: 'M3XT8R' }),
            cambiarCodigo: vi.fn(async () => ({ arbitro: 'B9HW2C', presentador: 'NUEVO2' })),
          },
        },
      ],
    });
    const f = TestBed.createComponent(Invitar);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    await vi.waitFor(() => {
      f.detectChanges();
      expect(el.textContent).toContain('M3XT8R');
    });

    el.querySelector<HTMLButtonElement>('.cambiar')!.click();
    f.detectChanges();
    expect(el.querySelector('[role=alertdialog]')).not.toBeNull();
    expect(el.textContent).toContain('M3XT8R');

    [...el.querySelectorAll<HTMLButtonElement>('.dialogo button')].find((b) => b.textContent?.includes('SÍ'))!.click();
    await vi.waitFor(() => {
      f.detectChanges();
      expect(el.textContent).toContain('NUEVO2');
    });
    expect(el.querySelector('[role=alertdialog]')).toBeNull();
  });

  it('si el servidor no responde, lo dice y deja reintentar', async () => {
    const f = montar(async () => {
      throw new Error('sin red');
    });
    await vi.waitFor(() => {
      f.detectChanges();
      expect(f.nativeElement.querySelector('[role=alert]')).not.toBeNull();
    });
    expect(f.nativeElement.textContent).toContain('Reintentar');
  });

  describe('nota de «Conectar pantalla» (A4 / A4c)', () => {
    it('sin pantalla conectada explica los pasos y no tiene nada que tocar', () => {
      const f = montar(async () => ({ arbitro: 'B9HW2C', presentador: 'M3XT8R' }));
      const nota = (f.nativeElement as HTMLElement).querySelector('.nota')!;

      expect(nota.textContent).toContain('SIN CONECTAR');
      expect(nota.querySelectorAll('li').length).toBe(3);
      expect(nota.textContent).toContain('«Más acciones» › «Conectar pantalla»');
      expect(nota.querySelectorAll('button, a, input').length).toBe(0);
    });

    it('con la pantalla conectada lo dice en vez de los pasos', () => {
      const f = montar(async () => ({ arbitro: 'B9HW2C', presentador: 'M3XT8R' }));
      f.componentRef.setInput('pantallaViva', true);
      f.detectChanges();
      const nota = (f.nativeElement as HTMLElement).querySelector('.nota')!;

      expect(nota.textContent).toContain('Pantalla grande conectada');
      expect(nota.textContent).toContain('EN VIVO');
      expect(nota.querySelectorAll('li').length).toBe(0);
    });
  });
});
