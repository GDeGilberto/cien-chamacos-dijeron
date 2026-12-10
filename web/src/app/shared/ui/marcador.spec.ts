import { TestBed } from '@angular/core/testing';
import { EquipoVista } from '../../core/contratos';
import { TEXTOS } from '../../core/textos';
import { Marcador } from './marcador';

const equipo = (enControl: boolean): EquipoVista => ({ nombre: 'Los Tamaleros', puntos: 10, enControl, jugadorEnTurno: 'Ana', avatar: 'chamaco', color: 'oro' });

function montar(variante: 'tablero' | 'celular', atenuado: boolean, turno = false) {
  const f = TestBed.createComponent(Marcador);
  f.componentRef.setInput('equipo', equipo(!atenuado));
  f.componentRef.setInput('lado', 'A');
  f.componentRef.setInput('variante', variante);
  f.componentRef.setInput('atenuado', atenuado);
  f.componentRef.setInput('turno', turno);
  f.detectChanges();
  return f.nativeElement as HTMLElement;
}

describe('Marcador', () => {
  it('en el tablero, el equipo que espera se atenúa (gris) y el que tiene el control no', () => {
    expect(montar('tablero', true).classList).toContain('atenuado');
    expect(montar('tablero', false).classList).not.toContain('atenuado');
  });

  it('en el celular, el que espera dice ESPERA y el que actúa dice TURNO', () => {
    const espera = montar('celular', true);
    expect(espera.classList).toContain('atenuado');
    expect(espera.querySelector('.estado')!.textContent).toContain(TEXTOS.staff.espera);
    expect(montar('celular', false, true).querySelector('.estado')!.textContent).toContain(TEXTOS.staff.turno);
  });
});
