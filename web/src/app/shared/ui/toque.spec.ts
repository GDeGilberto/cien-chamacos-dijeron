import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BotonStaff } from './boton-staff';
import { Pulsar } from './pulsar';

function puntero(tipo: string, x: number, y: number, extra: PointerEventInit = {}): Event {
  // jsdom no trae PointerEvent: un MouseEvent con pointerId basta para los manejadores.
  const e = new MouseEvent(tipo, { bubbles: true, clientX: x, clientY: y, button: 0, ...extra });
  Object.defineProperty(e, 'pointerId', { value: 1 });
  return e;
}

@Component({
  imports: [Pulsar, BotonStaff],
  template: `
    <button type="button" class="fila" (appPulsar)="filas.set(filas() + 1)">fila</button>
    <app-boton-staff (pulsar)="botones.set(botones() + 1)">BOTÓN</app-boton-staff>
  `,
})
class Prueba {
  readonly filas = signal(0);
  readonly botones = signal(0);
}

function montar() {
  const f = TestBed.createComponent(Prueba);
  f.detectChanges();
  const el = f.nativeElement as HTMLElement;
  return { f, fila: el.querySelector('.fila')!, boton: el.querySelector('app-boton-staff button')! };
}

describe('Toque vs. arrastre', () => {
  for (const caso of ['fila', 'boton'] as const) {
    const contador = (p: Prueba) => (caso === 'fila' ? p.filas() : p.botones());

    it(`${caso}: un toque quieto dispara al soltar`, () => {
      const m = montar();
      m[caso].dispatchEvent(puntero('pointerdown', 100, 100));
      expect(contador(m.f.componentInstance)).toBe(0);
      m[caso].dispatchEvent(puntero('pointermove', 104, 103));
      m[caso].dispatchEvent(puntero('pointerup', 104, 103));
      expect(contador(m.f.componentInstance)).toBe(1);
    });

    it(`${caso}: arrastrar más de 10 px (scroll) no dispara`, () => {
      const m = montar();
      m[caso].dispatchEvent(puntero('pointerdown', 100, 100));
      m[caso].dispatchEvent(puntero('pointermove', 100, 140));
      m[caso].dispatchEvent(puntero('pointermove', 100, 102));
      m[caso].dispatchEvent(puntero('pointerup', 100, 102));
      expect(contador(m.f.componentInstance)).toBe(0);
    });

    it(`${caso}: pointercancel o scroll cancelan el toque`, () => {
      const m = montar();
      m[caso].dispatchEvent(puntero('pointerdown', 100, 100));
      m[caso].dispatchEvent(puntero('pointercancel', 100, 100));
      m[caso].dispatchEvent(puntero('pointerup', 100, 100));
      m[caso].dispatchEvent(puntero('pointerdown', 100, 100));
      window.dispatchEvent(new Event('scroll'));
      m[caso].dispatchEvent(puntero('pointerup', 100, 100));
      expect(contador(m.f.componentInstance)).toBe(0);
    });

    it(`${caso}: Enter/Espacio (click de teclado) dispara`, () => {
      const m = montar();
      m[caso].dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
      expect(contador(m.f.componentInstance)).toBe(1);
    });
  }
});
