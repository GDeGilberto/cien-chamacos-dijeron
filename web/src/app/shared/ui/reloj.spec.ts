import { TestBed } from '@angular/core/testing';
import { RelojVista } from '../../core/contratos';
import { RelojServidor } from '../../core/reloj-servidor';
import { estadoDelReloj, Reloj, segundosRestantes } from './reloj';

const reloj = (r: Partial<RelojVista>): RelojVista => ({ tipo: 'Turno', venceEpochMs: null, restanteMs: null, masTiempoUsado: false, ...r });

describe('Reloj', () => {
  it('cuenta hacia arriba y nunca pasa de la duración del reloj', () => {
    expect(segundosRestantes(reloj({ venceEpochMs: 10_000 }), 5_500)).toBe(5);
    expect(segundosRestantes(reloj({ venceEpochMs: 60_000 }), 0)).toBe(5);
    expect(segundosRestantes(reloj({ tipo: 'Robo', venceEpochMs: 60_000 }), 0)).toBe(10);
    expect(segundosRestantes(reloj({ venceEpochMs: 60_000, masTiempoUsado: true }), 0)).toBe(10);
    expect(segundosRestantes(reloj({ venceEpochMs: 1_000 }), 5_000)).toBe(0);
  });

  it('estados: últimos 3 s, vencido con restanteMs 0, pausado sin fecha (también en la pausa recuperada)', () => {
    expect(estadoDelReloj(reloj({ venceEpochMs: 10_000 }), 5_000)).toBe('normal');
    expect(estadoDelReloj(reloj({ venceEpochMs: 10_000 }), 7_500)).toBe('ultimos');
    expect(estadoDelReloj(reloj({ restanteMs: 0 }), 0)).toBe('vencido');
    expect(estadoDelReloj(reloj({ restanteMs: 3_000 }), 0)).toBe('pausado');
    expect(estadoDelReloj(reloj({ restanteMs: null }), 0)).toBe('pausado');
  });

  it('usa la hora del servidor (desfase) y en pausa recuperada no pinta "TIEMPO"', () => {
    TestBed.inject(RelojServidor).desfaseMs.set(2_000);
    const f = TestBed.createComponent(Reloj);
    f.componentRef.setInput('reloj', reloj({ venceEpochMs: Date.now() + 4_000 }));
    f.detectChanges();
    expect((f.nativeElement as HTMLElement).textContent).toContain('2');
    f.componentRef.setInput('reloj', reloj({ restanteMs: null }));
    f.detectChanges();
    expect((f.nativeElement as HTMLElement).textContent).not.toContain('TIEMPO');
  });

  it('desfase con el header Date (ignora menos de 1 s)', () => {
    const r = TestBed.inject(RelojServidor);
    r.conHeaderDate(new Date(100_000).toUTCString(), 100_000, 100_200);
    expect(r.desfaseMs()).toBe(0);
    r.conHeaderDate(new Date(110_000).toUTCString(), 100_000, 100_200);
    expect(r.desfaseMs()).toBe(10_400);
  });
});
