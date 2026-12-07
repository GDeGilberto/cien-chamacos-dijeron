import { VistaTablero } from '../../core/contratos';
import { ESCENAS, SimuladorJuego } from '../../core/simulador/simulador';
import { montarPantalla, simuladorEn } from '../../pantallas.testing';
import { PantallaStaff } from './staff';

const tablero = (sim: SimuladorJuego) => sim.vista('Tablero').payload as VistaTablero;

describe('CaraStaff: paso responde', () => {
  it('muestra la pregunta siempre visible y sin el marcador de equipos', async () => {
    const sim = simuladorEn(ESCENAS['responde']);
    const { el, conexion } = await montarPantalla(PantallaStaff, sim);
    try {
      const texto = conexion.vista<'Staff'>()!.pregunta?.texto ?? '';
      expect(texto).not.toBe('');
      expect(el.querySelector('app-lista-respuestas')).not.toBeNull();
      expect(el.querySelector('app-cabecera-staff .pregunta')!.textContent).toContain(texto);
      expect(el.querySelector('app-cabecera-staff .marcador')).toBeNull();
      expect(el.textContent).not.toContain('SOLO TÚ');
    } finally {
      sim.cerrar();
    }
  });

  it('el ojo muestra la pregunta en el tablero sin ocultarla en el staff (D-45)', async () => {
    const sim = simuladorEn(ESCENAS['responde']);
    const { f, el, conexion } = await montarPantalla(PantallaStaff, sim);
    try {
      const texto = conexion.vista<'Staff'>()!.pregunta?.texto ?? '';
      const ojo = () => el.querySelector<HTMLButtonElement>('app-cabecera-staff .ojo')!;
      expect(ojo().getAttribute('role')).toBe('switch');
      expect(ojo().getAttribute('aria-pressed')).toBe('false');
      expect(ojo().textContent).toContain('No se ve en el tablero');
      expect(tablero(sim).pregunta).toBeNull();

      ojo().click();
      await vi.waitFor(() => {
        f.detectChanges();
        expect(ojo().getAttribute('aria-pressed')).toBe('true');
      });
      expect(ojo().textContent).toContain('Visible en el tablero');
      expect(tablero(sim).pregunta?.texto).toBe(texto);
      expect(el.querySelector('app-cabecera-staff .pregunta')!.textContent).toContain(texto);

      ojo().click();
      await vi.waitFor(() => {
        f.detectChanges();
        expect(ojo().getAttribute('aria-pressed')).toBe('false');
      });
      expect(tablero(sim).pregunta).toBeNull();
      expect(el.querySelector('app-cabecera-staff .pregunta')!.textContent).toContain(texto);
    } finally {
      sim.cerrar();
    }
  });

  it('en la ronda (control) no hay ojo: el tablero ya ve la pregunta', async () => {
    const sim = simuladorEn(ESCENAS['ronda']);
    const { el } = await montarPantalla(PantallaStaff, sim);
    try {
      expect(el.querySelector('app-cabecera-staff .ojo')).toBeNull();
      expect(tablero(sim).pregunta).not.toBeNull();
    } finally {
      sim.cerrar();
    }
  });
});

describe('CaraStaff: paso botón', () => {
  it('muestra la pregunta grande y ya no la línea de la respuesta #1', async () => {
    const sim = simuladorEn(ESCENAS['cara']);
    const { el, conexion } = await montarPantalla(PantallaStaff, sim);
    try {
      const texto = conexion.vista<'Staff'>()!.pregunta?.texto ?? '';
      expect(el.querySelector('app-cabecera-staff .pregunta.enorme')!.textContent).toContain(texto);
      expect(el.textContent).not.toContain('SOLO TÚ');
      expect(el.querySelector('.tarjeta')).toBeNull();
    } finally {
      sim.cerrar();
    }
  });
});

describe('Marcador del staff: equipo en turno y equipo en espera (gris)', () => {
  const tarjetas = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('app-cabecera-staff app-marcador')];

  it('en el robo resalta al ladron (TURNO) y apaga al equipo en control (ESPERA)', async () => {
    const sim = simuladorEn(ESCENAS['robo']);
    const { el, conexion } = await montarPantalla(PantallaStaff, sim);
    try {
      const c = conexion.vista<'Staff'>()!.comun;
      const [a, b] = tarjetas(el);
      const [ladron, control] = c.a.enControl ? [b, a] : [a, b];
      expect(ladron.classList.contains('turno')).toBe(true);
      expect(ladron.classList.contains('atenuado')).toBe(false);
      expect(ladron.textContent).toContain('TURNO');
      expect(control.classList.contains('atenuado')).toBe(true);
      expect(control.classList.contains('turno')).toBe(false);
      expect(control.textContent).toContain('ESPERA');
    } finally {
      sim.cerrar();
    }
  });

  it('en la ronda resalta al equipo en control y apaga al otro', async () => {
    const sim = simuladorEn(ESCENAS['ronda']);
    const { el, conexion } = await montarPantalla(PantallaStaff, sim);
    try {
      const c = conexion.vista<'Staff'>()!.comun;
      const [a, b] = tarjetas(el);
      const [control, otro] = c.a.enControl ? [a, b] : [b, a];
      expect(control.classList.contains('turno')).toBe(true);
      expect(otro.classList.contains('atenuado')).toBe(true);
    } finally {
      sim.cerrar();
    }
  });
});
