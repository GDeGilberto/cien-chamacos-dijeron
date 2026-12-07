import { TestBed } from '@angular/core/testing';
import { CasillaVista } from '../../core/contratos';
import { Casilla, VarianteCasilla } from './casilla';

function pintar(casilla: CasillaVista, variante: VarianteCasilla = 'tablero'): HTMLElement {
  const f = TestBed.createComponent(Casilla);
  f.componentRef.setInput('casilla', casilla);
  f.componentRef.setInput('variante', variante);
  f.detectChanges();
  return f.nativeElement as HTMLElement;
}

describe('Casilla', () => {
  it('oculta: solo muestra el número', () => {
    const el = pintar({ numero: 3, revelada: false, texto: null, puntos: null });
    expect(el.querySelector('.numero')?.textContent).toBe('3');
    expect(el.querySelector('.texto')).toBeNull();
    expect(el.querySelector('.puntos')).toBeNull();
  });

  it('no pinta el texto de una oculta en el tablero aunque llegara por error', () => {
    const el = pintar({ numero: 1, revelada: false, texto: 'TAMALES', puntos: 30 });
    expect(el.textContent).not.toContain('TAMALES');
    expect(el.textContent).not.toContain('30');
  });

  it('revelada: muestra texto y puntos', () => {
    const el = pintar({ numero: 1, revelada: true, texto: 'TAMALES', puntos: 30 });
    expect(el.querySelector('.texto')?.textContent).toBe('TAMALES');
    expect(el.querySelector('.puntos')?.textContent).toBe('30');
  });

  it('en el celular del staff la oculta sí muestra el texto', () => {
    const el = pintar({ numero: 2, revelada: false, texto: 'PONCHE', puntos: 24 }, 'celular');
    expect(el.textContent).toContain('PONCHE');
  });

  it('faltante (fin de ronda): con la señal explícita pinta el texto y 0 puntos, sin etiqueta', () => {
    // R-BAN-03: llegan con revelada=false, texto y 0 puntos; el padre las marca como faltantes.
    const f = TestBed.createComponent(Casilla);
    f.componentRef.setInput('casilla', { numero: 6, revelada: false, texto: 'ROMERITOS', puntos: 0 });
    f.componentRef.setInput('faltante', true);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.textContent).toContain('ROMERITOS');
    expect(el.textContent).not.toContain('NO SALIÓ');
    expect(el.querySelector('.faltante-etiqueta')).toBeNull();
    expect(el.querySelector('.puntos')?.textContent).toBe('0');
    expect(el.classList).toContain('faltante');
  });

  it('sin la señal, una oculta con texto y 0 puntos NO se pinta en el tablero (no se deduce de puntos === 0)', () => {
    for (const variante of ['tablero', 'compacta', 'cara'] as const) {
      const el = pintar({ numero: 6, revelada: false, texto: 'ROMERITOS', puntos: 0 }, variante);
      expect(el.textContent, variante).not.toContain('ROMERITOS');
      expect(el.textContent, variante).not.toContain('NO SALIÓ');
    }
  });

  it('faltante sin texto no pinta nada', () => {
    const f = TestBed.createComponent(Casilla);
    f.componentRef.setInput('casilla', { numero: 6, revelada: false, texto: null, puntos: null });
    f.componentRef.setInput('faltante', true);
    f.detectChanges();
    expect((f.nativeElement as HTMLElement).querySelector('.texto')).toBeNull();
  });

  it('faltante: se voltea al aparecer (la rejilla del fin de ronda no anima las reveladas, pero sí lo que el staff muestra)', () => {
    const f = TestBed.createComponent(Casilla);
    f.componentRef.setInput('casilla', { numero: 6, revelada: false, texto: 'ROMERITOS', puntos: 0 });
    f.componentRef.setInput('faltante', true);
    f.componentRef.setInput('animar', false);
    f.detectChanges();
    expect((f.nativeElement as HTMLElement).querySelector('.volteo.faltante')).not.toBeNull();
  });

  it('animar=false: la revelada no se voltea de nuevo', () => {
    const f = TestBed.createComponent(Casilla);
    f.componentRef.setInput('casilla', { numero: 1, revelada: true, texto: 'TAMALES', puntos: 30 });
    f.componentRef.setInput('animar', false);
    f.detectChanges();
    expect((f.nativeElement as HTMLElement).querySelector('.volteo')).toBeNull();
  });
});