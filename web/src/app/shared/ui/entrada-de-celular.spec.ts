import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { ConexionJuego, EstadoDeEntrada, SolicitudPendiente, TomaDeControl } from '../../core/conexion-juego';
import { TEXTOS } from '../../core/textos';
import { ANTI_TOQUE_MS, EntradaDeCelular } from './entrada-de-celular';

const T = TEXTOS.entrada;

function montar() {
  const entrada = signal<EstadoDeEntrada>({ fase: 'normal' });
  const solicitud = signal<SolicitudPendiente | null>(null);
  const puedeTomar = signal(false);
  const toma = signal<TomaDeControl>('ninguno');
  const conexion = {
    entrada,
    solicitud,
    puedeTomar,
    toma,
    pedirTomarControl: vi.fn(() => toma.set('confirmando')),
    cancelarTomarControl: vi.fn(() => toma.set('ninguno')),
    tomarControl: vi.fn(() => Promise.resolve()),
    rolDeEntrada: () => 'Staff' as const,
    responderSolicitud: vi.fn(() => Promise.resolve()),
    noMolestar: vi.fn(() => Promise.resolve(true)),
    cancelarEspera: vi.fn(() => Promise.resolve()),
    pedirOtraVez: vi.fn(),
  };
  TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: ConexionJuego, useValue: conexion }] });
  const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const f: ComponentFixture<EntradaDeCelular> = TestBed.createComponent(EntradaDeCelular);
  f.detectChanges();
  const el = f.nativeElement as HTMLElement;
  const boton = (texto: string) => [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) => (b.textContent ?? '').includes(texto));
  const ver = async () => {
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
  };
  return { f, el, conexion, entrada, solicitud, puedeTomar, toma, navegar, boton, ver };
}

describe('EntradaDeCelular · No molestar (R-SAL-16, Figma 21 · I1 e I13)', () => {
  it('el enlace del aviso activa «No molestar» y contesta que no a este pedido', async () => {
    const { solicitud, boton, conexion, ver } = montar();
    solicitud.set({ rol: 'Staff', venceMs: Date.now() + 15_000 });
    await ver();
    expect(boton(T.titular.noMolestar)!.disabled).toBe(true);

    await new Promise((r) => setTimeout(r, ANTI_TOQUE_MS + 400));
    await ver();
    boton(T.titular.noMolestar)!.click();
    await vi.waitFor(() => expect(conexion.responderSolicitud).toHaveBeenCalledWith(false));
    expect(conexion.noMolestar).toHaveBeenCalledWith(true);
  });

  it('a quien pide entrar le dice que no lo atienden y le cuenta cuánto falta, sin dejarlo insistir antes', async () => {
    const { el, entrada, boton, conexion, ver } = montar();
    entrada.set({ fase: 'noAtiende', hastaMs: Date.now() + 300_000 });
    await ver();

    expect(el.textContent).toContain(T.noAtiende.titulo);
    expect(el.textContent).toContain(T.noAtiende.cuerpo('árbitro'));
    const otraVez = boton(T.rechazado.otraVez)!;
    expect(otraVez.disabled).toBe(true);
    expect(otraVez.textContent).toMatch(/[45]:\d\d/);
    otraVez.click();
    expect(conexion.pedirOtraVez).not.toHaveBeenCalled();
  });
});

describe('EntradaDeCelular (R-SAL-13)', () => {
  it('sin nada que decir no pinta nada', () => {
    const { el } = montar();
    expect(el.querySelector('[role=alertdialog], main')).toBeNull();
  });

  it('al que ya está le avisa, con los botones sin responder un instante (anti-toque), y «No permitir» responde que no', async () => {
    const { el, solicitud, boton, conexion, ver } = montar();
    solicitud.set({ rol: 'Staff', venceMs: Date.now() + 15_000 });
    await ver();

    const dialogo = el.querySelector('[role=alertdialog]')!;
    expect(dialogo.textContent).toContain(T.titular.titulo);
    expect(dialogo.textContent).toContain(T.titular.cuerpo('árbitro'));
    expect(boton(T.titular.no)!.disabled).toBe(true);
    expect(boton(T.titular.si)!.disabled).toBe(true);

    await new Promise((r) => setTimeout(r, ANTI_TOQUE_MS + 400));
    await ver();
    expect(boton(T.titular.no)!.disabled).toBe(false);
    boton(T.titular.no)!.click();
    expect(conexion.responderSolicitud).toHaveBeenCalledWith(false);
  });

  it('«Dejar entrar» responde que sí', async () => {
    const { solicitud, boton, conexion, ver } = montar();
    solicitud.set({ rol: 'Staff', venceMs: Date.now() + 15_000 });
    await new Promise((r) => setTimeout(r, ANTI_TOQUE_MS + 400));
    await ver();
    boton(T.titular.si)!.click();
    expect(conexion.responderSolicitud).toHaveBeenCalledWith(true);
  });

  it('al que espera le dice que espera y «Cancelar» avisa y lo saca a la portada', async () => {
    const { el, entrada, boton, conexion, navegar, ver } = montar();
    entrada.set({ fase: 'esperando', venceMs: Date.now() + 12_000 });
    await ver();
    expect(el.querySelector('h1')?.textContent).toContain(T.espera.titulo('árbitro'));

    boton(T.espera.cancelar)!.click();
    await ver();
    expect(conexion.cancelarEspera).toHaveBeenCalled();
    expect(navegar).toHaveBeenCalledWith(['/'], { replaceUrl: true });
  });

  it('si le dijeron que no, «Pedir otra vez» espera su minuto y muestra la cuenta', async () => {
    const { el, entrada, boton, ver } = montar();
    entrada.set({ fase: 'rechazado', hastaMs: Date.now() + 45_000 });
    await ver();
    expect(el.querySelector('h1')?.textContent).toContain(T.rechazado.titulo);
    const otraVez = boton(T.rechazado.otraVez)!;
    expect(otraVez.disabled).toBe(true);
    expect(otraVez.textContent).toMatch(/0:4\d/);
  });

  it('pasado el minuto se puede pedir otra vez', async () => {
    const { entrada, boton, conexion, ver } = montar();
    entrada.set({ fase: 'rechazado', hastaMs: Date.now() - 5000 });
    await ver();
    boton(T.rechazado.otraVez)!.click();
    expect(conexion.pedirOtraVez).toHaveBeenCalled();
  });

  it('tras dos «no» solo queda salir', async () => {
    const { el, entrada, ver } = montar();
    entrada.set({ fase: 'cerrado' });
    await ver();
    expect(el.querySelector('h1')?.textContent).toContain(T.cerrado.titulo);
    expect([...el.querySelectorAll('button')].map((b) => b.textContent?.trim())).toEqual([T.rechazado.salir]);
  });

  it('al que sacaron le dice que cedió el control y puede pedirlo de vuelta', async () => {
    const { el, entrada, boton, conexion, ver } = montar();
    entrada.set({ fase: 'desplazado' });
    await ver();
    expect(el.querySelector('h1')?.textContent).toContain(T.desplazado.titulo);
    boton(T.desplazado.pedir)!.click();
    expect(conexion.pedirOtraVez).toHaveBeenCalled();
  });
  describe('R-SAL-14 · tomar el control', () => {
    it('el invitado no ve el botón: solo el dueño que espera (o está «ocupado»)', async () => {
      const { entrada, puedeTomar, boton, ver } = montar();
      entrada.set({ fase: 'esperando', venceMs: Date.now() + 15_000 });
      await ver();
      expect(boton(T.tomar.boton)).toBeUndefined();

      puedeTomar.set(true);
      await ver();
      expect(boton(T.tomar.boton)).toBeDefined();

      entrada.set({ fase: 'ocupado' });
      await ver();
      expect(boton(T.tomar.boton)).toBeDefined();
    });

    it('el botón abre la ventana, que nombra el rol, y «Tomar el control» toma; «Cancelar» solo la cierra', async () => {
      const { el, entrada, puedeTomar, toma, boton, conexion, ver } = montar();
      entrada.set({ fase: 'esperando', venceMs: Date.now() + 15_000 });
      puedeTomar.set(true);
      await ver();

      boton(T.tomar.boton)!.click();
      await ver();
      const dialogo = el.querySelector('[role=alertdialog]')!;
      expect(dialogo.textContent).toContain(T.tomar.titulo);
      expect(dialogo.textContent).toContain(T.tomar.cuerpo('árbitro'));

      boton(T.tomar.cancelar)!.click();
      await ver();
      expect(el.querySelector('[role=alertdialog]')).toBeNull();
      expect(conexion.tomarControl).not.toHaveBeenCalled();

      toma.set('confirmando');
      await ver();
      boton(T.tomar.confirmar)!.click();
      expect(conexion.tomarControl).toHaveBeenCalledTimes(1);
    });

    it('mientras toma, el botón dice «Tomando…» y no responde; si falla, avisa y deja reintentar', async () => {
      const { el, toma, boton, ver } = montar();
      toma.set('tomando');
      await ver();
      expect(boton(T.tomar.tomando)!.disabled).toBe(true);
      expect(boton(T.tomar.cancelar)).toBeUndefined();

      toma.set('error');
      await ver();
      expect(el.querySelector('[role=alertdialog]')!.textContent).toContain(T.tomar.error);
      expect(boton(T.tomar.reintentar)).toBeDefined();
      expect(boton(T.tomar.cancelar)).toBeDefined();
    });

    it('al que sacó el organizador solo le queda «Salir» (sin pedir de vuelta)', async () => {
      const { el, entrada, boton, navegar, ver } = montar();
      entrada.set({ fase: 'organizador' });
      await ver();
      expect(el.querySelector('h1')?.textContent).toContain(T.organizador.titulo);
      expect(el.querySelector('main')?.textContent).toContain(T.organizador.cuerpo('árbitro'));
      expect(boton(T.desplazado.pedir)).toBeUndefined();
      expect(el.querySelectorAll('button')).toHaveLength(1);

      boton(T.organizador.salir)!.click();
      expect(navegar).toHaveBeenCalledWith(['/'], { replaceUrl: true });
    });

    it('al que esperaba y le ganó el organizador le deja intentar de nuevo o salir', async () => {
      const { el, entrada, boton, conexion, ver } = montar();
      entrada.set({ fase: 'tomado' });
      await ver();
      expect(el.querySelector('h1')?.textContent).toContain(T.tomado.titulo);
      boton(T.rechazado.otraVez)!.click();
      expect(conexion.pedirOtraVez).toHaveBeenCalled();
    });
  });
});
