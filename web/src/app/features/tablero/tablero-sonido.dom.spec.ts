import { TestBed } from '@angular/core/testing';
import { fabricaFalsa } from '../../core/audio-falso.testing';
import { FABRICA_AUDIO } from '../../core/vista-previa';
import { VistaStaff } from '../../core/contratos';
import { ServicioSonido } from '../../core/sonido/servicio-sonido';
import { TEXTOS } from '../../core/textos';
import { ESCENAS } from '../../core/simulador/simulador';
import { montarPantalla, simuladorEn } from '../../pantallas.testing';
import { PantallaTablero, SIN_CONEXION_LETRERO_MS } from './tablero';

const t = TEXTOS.tablero;

/** La canción de la partida no usa el `Audio` de jsdom (no implementa `play`). */
beforeEach(() => TestBed.configureTestingModule({ providers: [{ provide: FABRICA_AUDIO, useValue: fabricaFalsa().fabrica }] }));

describe('Tablero: sonido sin activar (D-51)', () => {
  it('muestra el botón grande sobre la escena y no el control; al activar desaparece y sale el control', async () => {
    const sim = simuladorEn(ESCENAS['ronda']);
    try {
      const { f, el } = await montarPantalla(PantallaTablero, sim);
      const sonido = f.debugElement.injector.get(ServicioSonido);
      const boton = () => el.querySelector<HTMLButtonElement>('app-activar-sonido button');
      expect(boton()?.textContent?.trim()).toBe(t.activarSonido);
      expect(el.querySelector('app-activar-sonido')?.textContent).toContain(t.sonidoApagadoTitulo);
      expect(el.querySelector('app-control-sonido [role="group"]')).toBeNull();

      sonido.listo.set(true);
      f.detectChanges();
      expect(boton()).toBeNull();
      expect(el.querySelector('app-control-sonido [role="group"]')).not.toBeNull();

      // Reaparece si el navegador vuelve a suspender el audio (statechange / visibilitychange).
      sonido.listo.set(false);
      f.detectChanges();
      expect(boton()).not.toBeNull();
    } finally {
      sim.cerrar();
    }
  });

  it('un clic en el botón, un clic en cualquier parte o cualquier tecla piden activar el sonido', async () => {
    const sim = simuladorEn(ESCENAS['ronda']);
    try {
      const { f, el } = await montarPantalla(PantallaTablero, sim);
      const activar = vi.spyOn(f.debugElement.injector.get(ServicioSonido), 'activar').mockResolvedValue(undefined);
      el.querySelector<HTMLButtonElement>('app-activar-sonido button')!.click();
      expect(activar).toHaveBeenCalledTimes(1); // el clic del botón no se cuenta dos veces
      el.querySelector<HTMLElement>('app-activar-sonido .velo')!.click();
      expect(activar).toHaveBeenCalledTimes(2);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'x' }));
      expect(activar).toHaveBeenCalledTimes(3);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', ctrlKey: true })); // un atajo del navegador no cuenta
      expect(activar).toHaveBeenCalledTimes(3);
    } finally {
      sim.cerrar();
    }
  });

  it('el staff ve si el tablero activó el sonido', async () => {
    const sim = simuladorEn(ESCENAS['ronda']);
    try {
      const { f } = await montarPantalla(PantallaTablero, sim);
      const staff = () => (sim.vista('Staff').payload as VistaStaff).tablero;
      expect(staff().sonidoActivo).toBe(false);
      f.debugElement.injector.get(ServicioSonido).listo.set(true);
      f.detectChanges();
      await vi.waitFor(() => expect(staff().sonidoActivo).toBe(true));
    } finally {
      sim.cerrar();
    }
  });
});

describe('Control de sonido del tablero (D-51)', () => {
  it('tiene una fila de música y una de efectos, cada una con su volumen', async () => {
    const sim = simuladorEn(ESCENAS['ronda']);
    try {
      const { f, el } = await montarPantalla(PantallaTablero, sim);
      const sonido = f.debugElement.injector.get(ServicioSonido);
      sonido.listo.set(true);
      f.detectChanges();
      const barra = (nombre: string) => el.querySelector<HTMLInputElement>(`input[aria-label="${nombre}"]`)!;
      barra('Volumen de la música').value = '35';
      barra('Volumen de la música').dispatchEvent(new Event('input'));
      expect(sonido.volumenMusica()).toBeCloseTo(0.35);
      expect(sonido.volumen()).toBeCloseTo(0.7);
      barra('Volumen de los efectos').value = '10';
      barra('Volumen de los efectos').dispatchEvent(new Event('input'));
      expect(sonido.volumen()).toBeCloseTo(0.1);
      expect(sonido.volumenMusica()).toBeCloseTo(0.35);
    } finally {
      sim.cerrar();
    }
  });
});

describe('Tablero sin conexión (D-51)', () => {
  afterEach(() => vi.useRealTimers());

  it('un corte breve solo muestra la píldora; a los 3 s sale el letrero central y al volver desaparece', async () => {
    const sim = simuladorEn(ESCENAS['ronda']);
    try {
      const { f, el, conexion } = await montarPantalla(PantallaTablero, sim);
      vi.useFakeTimers();
      const pildora = () => el.querySelector('.banner-conexion');
      const letrero = () => el.querySelector('app-letrero-reconectando');
      expect(pildora()).toBeNull();

      conexion.transporte.set('reconectando');
      f.detectChanges();
      expect(pildora()?.textContent).toContain(t.sinConexion);
      expect(letrero()).toBeNull();

      vi.advanceTimersByTime(SIN_CONEXION_LETRERO_MS - 1);
      f.detectChanges();
      expect(letrero()).toBeNull();
      vi.advanceTimersByTime(1);
      f.detectChanges();
      expect(letrero()?.textContent).toContain(t.reconectandoTitulo);
      expect(letrero()?.textContent).toContain(t.reconectandoDetalle);
      expect(pildora()).toBeNull();

      conexion.transporte.set('conectado');
      conexion.esperandoVistaNueva.set(false);
      f.detectChanges();
      expect(letrero()).toBeNull();
      expect(pildora()).toBeNull();
    } finally {
      sim.cerrar();
    }
  });

  it('si la conexión vuelve antes de 3 s nunca sale el letrero', async () => {
    const sim = simuladorEn(ESCENAS['ronda']);
    try {
      const { f, el, conexion } = await montarPantalla(PantallaTablero, sim);
      vi.useFakeTimers();
      conexion.transporte.set('reconectando');
      f.detectChanges();
      vi.advanceTimersByTime(2000);
      conexion.transporte.set('conectado');
      conexion.esperandoVistaNueva.set(false);
      f.detectChanges();
      vi.advanceTimersByTime(5000);
      f.detectChanges();
      expect(el.querySelector('app-letrero-reconectando')).toBeNull();
    } finally {
      sim.cerrar();
    }
  });
});
