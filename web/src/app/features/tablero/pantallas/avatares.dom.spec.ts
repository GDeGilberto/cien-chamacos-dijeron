import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { VistaTablero } from '../../../core/contratos';
import { EmocionTablero } from '../../../core/emocion-tablero';
import { ESCENAS } from '../../../core/simulador/simulador';
import { simuladorEn } from '../../../pantallas.testing';
import { CaraACaraTablero } from './cara-a-cara';
import { EmpateTablero } from './empate';
import { GanadorTablero } from './ganador';
import { PausaTablero } from './pausa';
import { PresentacionTablero } from './presentacion';
import { RoboTablero } from './robo';
import { RondaTablero } from './ronda';

function vistaDe(escena: number | string): VistaTablero {
  const sim = simuladorEn(escena);
  try {
    return structuredClone(sim.vista('Tablero').payload as VistaTablero);
  } finally {
    sim.cerrar();
  }
}

/** Monta la pantalla con la vista y devuelve el estado (clase `e-…`) y el tamaño de cada avatar, en orden. */
function avatares<T>(tipo: Type<T>, v: VistaTablero, entradas: Record<string, unknown> = {}, alVer = true) {
  if (alVer) TestBed.inject(EmocionTablero).alVer(v);
  const f = TestBed.createComponent(tipo);
  f.componentRef.setInput('vista', v);
  for (const [k, val] of Object.entries(entradas)) f.componentRef.setInput(k, val);
  f.detectChanges();
  const el = f.nativeElement as HTMLElement;
  return [...el.querySelectorAll('app-avatar')].map((a) => ({
    estado: [...a.classList].find((c) => c.startsWith('e-'))!.slice(2),
    tamano: Number(a.querySelector('svg')!.getAttribute('width')),
  }));
}

const cara = (cambios: Partial<VistaTablero['comun']> = {}): VistaTablero => {
  const v = vistaDe(ESCENAS['cara']);
  return { ...v, comun: { ...v.comun, fase: 'CaraACara', primeroEnCara: null, intentos: [], muerteSubita: null, ...cambios } };
};

describe('Avatares en las pantallas del tablero', () => {
  it('presentación: un avatar de 280 px por equipo, en espera', () => {
    expect(avatares(PresentacionTablero, vistaDe(0))).toEqual([
      { estado: 'espera', tamano: 280 },
      { estado: 'espera', tamano: 280 },
    ]);
  });

  it('cara a cara: 210 px, los dos piensan con los botones abiertos', () => {
    expect(avatares(CaraACaraTablero, cara())).toEqual([
      { estado: 'pensando', tamano: 210 },
      { estado: 'pensando', tamano: 210 },
    ]);
  });

  it('cara a cara: quien ganó el botón está feliz y el rival dice ay', () => {
    expect(avatares(CaraACaraTablero, cara({ primeroEnCara: 'B' })).map((a) => a.estado)).toEqual(['ay', 'feliz']);
  });

  it('desempate: ¡EMPATE! con los dos pensando a 320 px', () => {
    const v = cara({ fase: 'Desempate' });
    expect(avatares(EmpateTablero, v)).toEqual([
      { estado: 'pensando', tamano: 320 },
      { estado: 'pensando', tamano: 320 },
    ]);
  });

  it('robo: el que roba va de ladrón a 190 px junto a ¡ROBO!, y el que perdió el control dice ay en su marcador', () => {
    const v = vistaDe(ESCENAS['robo']);
    const r = avatares(RoboTablero, v);
    expect(r[0]).toEqual({ estado: 'ladron', tamano: 190 });
    const pierde = v.comun.a.enControl ? 0 : 1;
    expect(r.slice(1).map((a) => a.estado)[pierde]).toBe('ay');
  });

  it('X grande: 300 px a cada lado; el equipo en control dice ay y el otro espera', () => {
    const v = vistaDe(ESCENAS['ronda']);
    const r = avatares(RondaTablero, v, { xReciente: 1 }).filter((a) => a.tamano === 300);
    const enControl = v.comun.a.enControl ? 0 : 1;
    expect(r.map((a) => a.estado)).toEqual(enControl === 0 ? ['ay', 'espera'] : ['espera', 'ay']);
  });

  it('ganador: el que gana celebra a 360 px a la izquierda y el otro está triste a 320 px', () => {
    const v = vistaDe(ESCENAS['fin-completo']);
    v.comun = { ...v.comun, fase: 'Terminada', ganador: 'B' };
    const r = avatares(GanadorTablero, v).filter((a) => a.tamano >= 320);
    expect(r).toEqual([
      { estado: 'celebra', tamano: 360 },
      { estado: 'triste', tamano: 320 },
    ]);
  });

  it('empate al terminar: los dos están felices', () => {
    const v = vistaDe(ESCENAS['fin-completo']);
    v.comun = { ...v.comun, fase: 'Terminada', ganador: null, a: { ...v.comun.a, puntos: 50 }, b: { ...v.comun.b, puntos: 50 } };
    expect(avatares(GanadorTablero, v).filter((a) => a.tamano === 320).map((a) => a.estado)).toEqual(['feliz', 'feliz']);
  });

  it('pausa: los dos en estado pausa a 340 px', () => {
    const v = vistaDe(ESCENAS['ronda']);
    v.comun = { ...v.comun, pausa: 'Operativa' };
    TestBed.inject(EmocionTablero).alVer(v);
    const f = TestBed.createComponent(PausaTablero);
    f.componentRef.setInput('tipo', 'Operativa');
    f.componentRef.setInput('equipos', { a: v.comun.a, b: v.comun.b });
    f.detectChanges();
    const el = (f.nativeElement as HTMLElement).querySelectorAll('app-avatar');
    expect([...el].map((a) => [...a.classList].find((c) => c.startsWith('e-')))).toEqual(['e-pausa', 'e-pausa']);
    expect(el[0].querySelector('svg')!.getAttribute('width')).toBe('340');
  });
});
