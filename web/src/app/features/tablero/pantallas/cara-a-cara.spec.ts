import { TestBed } from '@angular/core/testing';
import { Equipo, VistaTablero } from '../../../core/contratos';
import { ESCENAS } from '../../../core/simulador/simulador';
import { TEXTOS } from '../../../core/textos';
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

  it('si el ganador del botón ya falló («No está»), el color pasa al rival y el banner nombra a su jugador', () => {
    const v = vistaDe(ESCENAS['responde']);
    v.comun.primeroEnCara = 'A';
    v.comun.intentos = [{ equipo: 'A', jugador: 'Luis', noEsta: true, numero: null, texto: null, puntos: null }];
    v.comun.reloj = null;
    const el = montarCara(v);
    expect(el.querySelector('.equipo.b')!.classList).toContain('destacado');
    expect(el.querySelector('.equipo.a')!.classList).toContain('atenuado');
    v.comun.reloj = { tipo: 'CaraACara', venceEpochMs: Date.now() + 5000, restanteMs: null, masTiempoUsado: false };
    const conReloj = montarCara(v);
    expect(conReloj.querySelector('.banner')!.textContent).toContain((v.comun.b.jugadorEnTurno ?? '').toUpperCase());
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

  it('en el Sorteo no se atenúa ninguno', () => {
    const el = montarCara(vistaDe('sorteo'));
    expect(el.querySelectorAll('.equipo.atenuado').length).toBe(0);
  });

  it('en la muerte súbita el equipo que habla va a color, el otro en gris, el centro dice VS y no hay ciclo (P-TAB-39 y 40)', () => {
    const v = vistaDe('muerte-subita');
    const ms = v.comun.muerteSubita!;
    expect(ms.habla).toBe('A');
    let el = montarCara(v);
    expect(el.querySelector('.titulo')!.textContent).toContain(TEXTOS.tablero.muerteSubita);
    expect(el.querySelector('.ya')!.textContent).toContain(TEXTOS.tablero.vs);
    expect(el.querySelector('.ciclo')).toBeNull();
    expect(el.querySelector('.equipo.a')!.classList).toContain('destacado');
    expect(el.querySelector('.equipo.b')!.classList).toContain('atenuado');
    expect(el.querySelector('.banner')!.textContent).toContain('RESPONDE');

    v.comun.muerteSubita = { habla: 'B', ciclo: 1, deCiclos: 2 }; // con límite, el tablero tampoco muestra ciclos
    el = montarCara(v);
    expect(el.querySelector('.equipo.b')!.classList).toContain('destacado');
    expect(el.querySelector('.equipo.a')!.classList).toContain('atenuado');
    expect(el.querySelector('.ciclo')).toBeNull();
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
