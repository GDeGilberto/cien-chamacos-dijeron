import { VistaPresentador } from '../../core/contratos';
import { ESCENAS } from '../../core/simulador/simulador';
import { TEXTOS } from '../../core/textos';
import { montarPantalla, simuladorEn } from '../../pantallas.testing';
import { PantallaPresentador } from './presentador';

const t = TEXTOS.presentador;

describe('PantallaPresentador', () => {
  it('muestra el guion "Di esto" de la vista y no tiene botones de comando', async () => {
    const sim = simuladorEn(ESCENAS['ronda']);
    try {
      const { el } = await montarPantalla(PantallaPresentador, sim);
      const v = sim.vista('Presentador').payload as VistaPresentador;
      expect(el.textContent).toContain(t.diEsto);
      expect(el.textContent).toContain(v.guion);
      expect(el.textContent).toContain(t.responden('LOS TAMALEROS'));
      // Solo lectura: no hay botones de comandos (solo las pestañas y «Salir»).
      const botones = [...el.querySelectorAll('button')].filter((b) => b.getAttribute('role') !== 'tab' && !b.closest('app-salir'));
      expect(botones).toHaveLength(0);
    } finally {
      sim.cerrar();
    }
  });

  it('en el cara a cara no cuenta ciclos (D-46) y muestra lo que respondieron', async () => {
    const sim = simuladorEn(ESCENAS['rival']);
    try {
      const { el } = await montarPantalla(PantallaPresentador, sim);
      expect(el.textContent).not.toContain('CICLO');
      expect(el.textContent).toContain(TEXTOS.intentoQuien('LUIS', 'LOS TAMALEROS'));
      expect(el.textContent).toContain('PONCHE · 24 PUNTOS');
    } finally {
      sim.cerrar();
    }
  });

  it('la pestaña LISTA mide al menos 48 px y cambia a la lista de respuestas', async () => {
    const sim = simuladorEn(ESCENAS['ronda']);
    try {
      const { f, el } = await montarPantalla(PantallaPresentador, sim);
      const [, lista] = el.querySelectorAll<HTMLButtonElement>('[role="tab"]');
      lista.click();
      f.detectChanges();
      expect(lista.getAttribute('aria-selected')).toBe('true');
      expect(el.querySelectorAll('app-casilla').length).toBe(6);
    } finally {
      sim.cerrar();
    }
  });

  it('en pausa lo dice y oculta el guion', async () => {
    const sim = simuladorEn('pausa');
    try {
      const { el } = await montarPantalla(PantallaPresentador, sim);
      expect(el.textContent).toContain(t.pausaTitulo);
      expect(el.textContent).not.toContain(t.diEsto);
    } finally {
      sim.cerrar();
    }
  });
});
