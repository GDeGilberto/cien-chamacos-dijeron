import { TestBed } from '@angular/core/testing';
import { Equipo, VistaTablero } from '../../../core/contratos';
import { ESCENAS } from '../../../core/simulador/simulador';
import { simuladorEn } from '../../../pantallas.testing';
import { CaraACaraTablero } from './cara-a-cara';

function vistaDe(escena: number | string): VistaTablero {
  const sim = simuladorEn(escena);
  try {
    return structuredClone(sim.vista('Tablero').payload as VistaTablero);
  } finally {
    sim.cerrar();
  }
}

function montarCara(vista: VistaTablero, controlGanado: Equipo | null = null): HTMLElement {
  const f = TestBed.createComponent(CaraACaraTablero);
  f.componentRef.setInput('vista', vista);
  f.componentRef.setInput('controlGanado', controlGanado);
  f.detectChanges();
  return f.nativeElement as HTMLElement;
}

describe('Cara a cara: el rival del ganador del botón se ve atenuado', () => {
  it('con primeroEnCara = A, B se atenúa y A se destaca', () => {
    const v = vistaDe(ESCENAS['responde']);
    v.comun.primeroEnCara = 'A';
    const el = montarCara(v);
    expect(el.querySelector('.equipo.a')!.classList).toContain('destacado');
    expect(el.querySelector('.equipo.a')!.classList).not.toContain('atenuado');
    expect(el.querySelector('.equipo.b')!.classList).toContain('atenuado');
    expect(el.querySelector('.equipo.b')!.classList).not.toContain('destacado');
    // El nombre y el capitán del atenuado siguen en el DOM (legibles).
    expect(el.querySelector('.equipo.b .nombre')!.textContent).toContain(v.comun.b.nombre);
  });

  it('con primeroEnCara = B, A se atenúa', () => {
    const v = vistaDe(ESCENAS['responde']);
    v.comun.primeroEnCara = 'B';
    const el = montarCara(v);
    expect(el.querySelector('.equipo.a')!.classList).toContain('atenuado');
    expect(el.querySelector('.equipo.b')!.classList).toContain('destacado');
  });

  it('no muestra el texto "N RESPUESTAS EN EL TABLERO"', () => {
    const el = montarCara(vistaDe(ESCENAS['responde']));
    expect(el.textContent).not.toMatch(/RESPUESTAS EN EL TABLERO/);
    expect(el.querySelector('.cuenta')).toBeNull();
  });

  it('sin ganador del botón no se atenúa ninguno', () => {
    const v = vistaDe(ESCENAS['cara']);
    v.comun.primeroEnCara = null;
    const el = montarCara(v);
    expect(el.querySelectorAll('.equipo.atenuado').length).toBe(0);
    expect(el.querySelectorAll('.equipo.destacado').length).toBe(0);
  });

  it('en EligeControl y en el Sorteo no se atenúa ninguno', () => {
    for (const escena of ['elige-control', 'sorteo']) {
      const el = montarCara(vistaDe(escena));
      expect(el.querySelectorAll('.equipo.atenuado').length, escena).toBe(0);
    }
  });

  it('en la transición de control ganado, el otro equipo se atenúa', () => {
    const v = vistaDe(ESCENAS['control']);
    v.comun.primeroEnCara = null;
    const el = montarCara(v, 'B');
    expect(el.querySelector('.equipo.b')!.classList).toContain('destacado');
    expect(el.querySelector('.equipo.a')!.classList).toContain('atenuado');
    expect(el.querySelector('.equipo.b')!.classList).not.toContain('atenuado');
  });
});

describe('Cara a cara: la pregunta depende del ojo del staff (D-45)', () => {
  it('sin pregunta en la vista muestra la caja oculta y no la pregunta', () => {
    const v = vistaDe(ESCENAS['responde']);
    expect(v.pregunta).toBeNull(); // por defecto el servidor no la manda
    const el = montarCara(v);
    expect(el.querySelector('.pregunta.oculta')).not.toBeNull();
    expect(el.querySelector('.pregunta .texto')).toBeNull();
  });

  it('con la pregunta en la vista (ojo encendido) muestra categoría y texto', () => {
    const v = vistaDe(ESCENAS['responde']);
    v.pregunta = { categoria: 'Navidad', texto: 'Nombra algo que se come en una posada' };
    const el = montarCara(v);
    expect(el.querySelector('.pregunta.oculta')).toBeNull();
    expect(el.querySelector('.pregunta .texto')!.textContent).toContain('posada');
    expect(el.querySelector('.pregunta .categoria')!.textContent).toContain('Navidad');
  });
});
