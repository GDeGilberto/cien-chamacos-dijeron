import { TestBed } from '@angular/core/testing';
import { VistaTablero } from '../../../core/contratos';
import { ESCENAS } from '../../../core/simulador/simulador';
import { simuladorEn } from '../../../pantallas.testing';
import { FinRondaTablero } from './fin-ronda';
import { RoboTablero } from './robo';
import { TEXTOS } from '../../../core/textos';

function vistaDe(escena: number | string): VistaTablero {
  const sim = simuladorEn(escena);
  try {
    return structuredClone(sim.vista('Tablero').payload as VistaTablero);
  } finally {
    sim.cerrar();
  }
}

describe('Robo con tablero', () => {
  it('muestra el texto de las reveladas, no el de las ocultas, y las 3 X, el banco y el reloj', () => {
    const v = vistaDe(ESCENAS['robo']);
    const f = TestBed.createComponent(RoboTablero);
    f.componentRef.setInput('vista', v);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelectorAll('app-casilla').length).toBe(v.casillas.length);
    for (const c of v.casillas) {
      if (c.revelada) expect(el.textContent).toContain(c.texto!);
    }
    expect(el.querySelectorAll('app-casilla .oculta').length).toBe(v.casillas.filter((c) => !c.revelada).length);
    expect(el.querySelectorAll('app-casilla .volteo').length).toBe(0);
    expect(el.textContent).toContain(TEXTOS.tablero.unaSolaOportunidad);
    expect(el.querySelector('app-contador-x')).not.toBeNull();
  });

  it('sin reloj (modo manual) no se pinta el cuadro rojo del reloj', () => {
    const v = vistaDe(ESCENAS['robo']);
    v.comun.modoManual = true;
    const f = TestBed.createComponent(RoboTablero);
    f.componentRef.setInput('vista', v);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('.reloj')).toBeNull();
    expect(el.querySelector('app-contador-x')).not.toBeNull();
    expect(el.querySelector('.banco')).not.toBeNull();
  });

  it('la pregunta usa la misma caja que la ronda y el cara a cara (categoría + texto)', () => {
    const v = vistaDe(ESCENAS['robo']);
    const f = TestBed.createComponent(RoboTablero);
    f.componentRef.setInput('vista', v);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('.pregunta .categoria')!.textContent).toContain(v.pregunta!.categoria);
    expect(el.querySelector('.pregunta .texto')!.textContent).toContain(v.pregunta!.texto);
  });

  it('una oculta que llegara con texto por error no se pinta', () => {
    const v = vistaDe(ESCENAS['robo']);
    const oculta = v.casillas.find((c) => !c.revelada)!;
    oculta.texto = 'SECRETO';
    oculta.puntos = 99;
    const f = TestBed.createComponent(RoboTablero);
    f.componentRef.setInput('vista', v);
    f.detectChanges();
    expect((f.nativeElement as HTMLElement).textContent).not.toContain('SECRETO');
  });
});

describe('Fin de ronda con tablero', () => {
  it('N reveladas + M faltantes = total, con anuncio y marcador', () => {
    const v = vistaDe(ESCENAS['fin']);
    // El servidor manda las restantes con texto y 0 puntos al cerrar.
    const restantes = v.casillas.filter((c) => !c.revelada);
    expect(restantes.length).toBeGreaterThan(0);
    restantes.forEach((c, i) => {
      c.texto = `RESTANTE ${i + 1}`;
      c.puntos = 0;
    });
    const f = TestBed.createComponent(FinRondaTablero);
    f.componentRef.setInput('vista', v);
    f.componentRef.setInput('marcadorAlCerrar', { A: v.comun.a.puntos - 40, B: v.comun.b.puntos });
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    const reveladas = v.casillas.filter((c) => c.revelada).length;
    expect(el.querySelectorAll('app-casilla').length).toBe(v.casillas.length);
    expect(el.querySelectorAll('app-casilla.faltante').length).toBe(restantes.length);
    expect(el.querySelectorAll('app-casilla.revelada').length).toBe(reveladas);
    expect(el.querySelectorAll('.faltante-etiqueta').length).toBe(0);
    for (const c of restantes) expect(el.textContent).toContain(c.texto!);
    expect(el.textContent).not.toContain('NO SALIÓ');
    expect(el.textContent).toContain(TEXTOS.tablero.seLlevan(v.comun.a.nombre.toUpperCase(), 40));
    expect(el.querySelectorAll('app-marcador').length).toBe(2);
    expect(el.querySelector('.mas')!.textContent).toContain('+40');
    expect(el.querySelector('.chips')).toBeNull();
  });

  it('mientras el staff no las muestra, las restantes siguen ocultas en el fin de ronda (D-38)', () => {
    const v = vistaDe(ESCENAS['fin']);
    const f = TestBed.createComponent(FinRondaTablero);
    f.componentRef.setInput('vista', v);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(v.casillas.filter((c) => !c.revelada).every((c) => c.texto === null)).toBe(true);
    expect(el.querySelectorAll('app-casilla.faltante').length).toBe(0);
    expect(el.textContent).not.toContain('NO SALIÓ');
    expect(el.querySelectorAll('app-casilla .oculta').length).toBe(v.casillas.filter((c) => !c.revelada).length);
  });

  it('cuando el staff las muestra salen como faltantes, sin etiqueta, y se voltean', () => {
    const v = vistaDe(ESCENAS['fin-completo']);
    const f = TestBed.createComponent(FinRondaTablero);
    f.componentRef.setInput('vista', v);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    const sinSalir = v.casillas.filter((c) => !c.revelada).length;
    expect(sinSalir).toBeGreaterThan(0);
    expect(el.querySelectorAll('app-casilla.faltante').length).toBe(sinSalir);
    expect(el.querySelectorAll('.faltante-etiqueta').length).toBe(0);
    expect(el.textContent).not.toContain('NO SALIÓ');
    expect(el.querySelectorAll('app-casilla').length).toBe(v.casillas.length);
    expect(el.querySelectorAll('app-casilla .volteo.faltante').length).toBe(sinSalir);
  });
});