import { TestBed } from '@angular/core/testing';
import { BotonMantener, MANTENER_MS } from './boton-mantener';

function montar() {
  const f = TestBed.createComponent(BotonMantener);
  f.componentRef.setInput('texto', 'MANTÉN PULSADO');
  let veces = 0;
  f.componentInstance.completar.subscribe(() => veces++);
  f.detectChanges();
  const boton = (f.nativeElement as HTMLElement).querySelector('button')!;
  const puntero = (tipo: string) => boton.dispatchEvent(new MouseEvent(tipo, { button: 0, bubbles: true }));
  const tecla = (tipo: 'keydown' | 'keyup', repeat = false) =>
    boton.dispatchEvent(new KeyboardEvent(tipo, { key: 'Enter', repeat, bubbles: true }));
  return { f, puntero, tecla, veces: () => veces };
}

describe('BotonMantener', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('se completa tras 800 ms sin soltar', () => {
    const b = montar();
    b.puntero('pointerdown');
    vi.advanceTimersByTime(MANTENER_MS - 1);
    expect(b.veces()).toBe(0);
    vi.advanceTimersByTime(1);
    expect(b.veces()).toBe(1);
  });

  it('soltar antes cancela', () => {
    const b = montar();
    b.puntero('pointerdown');
    vi.advanceTimersByTime(500);
    b.puntero('pointerup');
    vi.advanceTimersByTime(2000);
    expect(b.veces()).toBe(0);
  });

  it('mantener la tecla (auto-repeat) no repite la acción', () => {
    const b = montar();
    b.tecla('keydown');
    vi.advanceTimersByTime(MANTENER_MS);
    for (let i = 0; i < 20; i++) {
      b.tecla('keydown', true);
      vi.advanceTimersByTime(100);
    }
    expect(b.veces()).toBe(1);
    b.tecla('keyup');
    b.tecla('keydown');
    vi.advanceTimersByTime(MANTENER_MS);
    expect(b.veces()).toBe(2);
  });

  it('seguir con el dedo encima después de completar no vuelve a disparar', () => {
    const b = montar();
    b.puntero('pointerdown');
    vi.advanceTimersByTime(MANTENER_MS * 4);
    expect(b.veces()).toBe(1);
  });
});
