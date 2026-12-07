import { ESCENAS } from '../../core/simulador/simulador';
import { montarPantalla, simuladorEn } from '../../pantallas.testing';
import { PantallaStaff } from './staff';

describe('CaraStaff: paso responde', () => {
  it('muestra la pregunta (ocultable con el ojo) sin el marcador de equipos', async () => {
    const sim = simuladorEn(ESCENAS['responde']);
    const { f, el, conexion } = await montarPantalla(PantallaStaff, sim);
    try {
      const texto = conexion.vista<'Staff'>()!.pregunta?.texto ?? '';
      expect(texto).not.toBe('');
      expect(el.querySelector('app-lista-respuestas')).not.toBeNull();
      const pregunta = el.querySelector('app-cabecera-staff .pregunta')!;
      expect(pregunta.textContent).toContain(texto);
      expect(el.querySelector('app-cabecera-staff .marcador')).toBeNull();
      el.querySelector<HTMLButtonElement>('app-cabecera-staff .ojo')!.click();
      f.detectChanges();
      expect(el.querySelector('app-cabecera-staff .pregunta')!.textContent).not.toContain(texto);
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
