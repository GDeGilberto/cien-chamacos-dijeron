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
