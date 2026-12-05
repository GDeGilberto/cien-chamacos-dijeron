// Ayudas de prueba: montar una pantalla real contra el simulador (sin red).
import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { API_JUEGO } from './core/api-juego';
import { ConexionJuego } from './core/conexion-juego';
import { FUENTE_DE_VISTAS } from './core/fuente-de-vistas';
import { ApiSimulada } from './core/simulador/api-simulada';
import { FuenteSimulada, PARTIDA_EJEMPLO, SimuladorJuego } from './core/simulador/simulador';

export function simuladorEn(escena: number | string): SimuladorJuego {
  const sim = new SimuladorJuego();
  if (typeof escena === 'string') {
    if (!sim.irAEscenaEspecial(escena)) throw new Error(`Escena desconocida: ${escena}`);
  } else {
    sim.crearPartida(PARTIDA_EJEMPLO, 'p1');
    sim.irAEscena(escena);
  }
  return sim;
}

/** Monta una pantalla con su conexión apuntando al simulador y espera a la primera vista. */
export async function montarPantalla<T>(
  componente: Type<T>,
  sim: SimuladorJuego,
): Promise<{ f: ComponentFixture<T>; el: HTMLElement; conexion: ConexionJuego }> {
  TestBed.configureTestingModule({
    imports: [componente],
    providers: [provideRouter([]), { provide: API_JUEGO, useValue: new ApiSimulada(sim) }],
  });
  TestBed.overrideComponent(componente, {
    add: { providers: [{ provide: FUENTE_DE_VISTAS, useValue: new FuenteSimulada(sim) }] },
  });
  const f = TestBed.createComponent(componente);
  f.detectChanges();
  const conexion = f.debugElement.injector.get(ConexionJuego);
  await vi.waitFor(() => expect(conexion.vista()).not.toBeNull());
  f.detectChanges();
  await f.whenStable();
  f.detectChanges();
  return { f, el: f.nativeElement as HTMLElement, conexion };
}
