import { ESCENAS } from '../../core/simulador/simulador';
import { TEXTOS } from '../../core/textos';
import { montarPantalla, simuladorEn } from '../../pantallas.testing';
import { PantallaStaff } from './staff';

const t = TEXTOS.staff;

async function abrirHoja(escena: number | string) {
  const sim = simuladorEn(escena);
  const m = await montarPantalla(PantallaStaff, sim);
  const mas = [...m.el.querySelectorAll('app-boton-staff button')].find((b) => b.getAttribute('aria-label') === t.masAcciones)!;
  mas.dispatchEvent(new MouseEvent('click', { detail: 0, bubbles: true }));
  m.f.detectChanges();
  await m.f.whenStable();
  m.f.detectChanges();
  return { ...m, sim, hoja: () => m.el.querySelector('app-hoja-acciones') };
}

describe('Hoja de más acciones (P-STF-20/21)', () => {
  it('solo ofrece lo permitido, mueve el foco adentro y se cierra con Escape', async () => {
    const { f, el, sim, hoja } = await abrirHoja(ESCENAS['ronda']);
    try {
      const texto = hoja()!.textContent ?? '';
      expect(texto).toContain(t.pausar);
      expect(texto).toContain(t.terminar);
      expect(texto).not.toContain(t.ajustarPuntos); // AjustarMarcador no se permite con la ronda en juego
      expect(hoja()!.contains(document.activeElement)).toBe(true);
      el.querySelector('.hoja')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      f.detectChanges();
      expect(hoja()).toBeNull();
    } finally {
      sim.cerrar();
    }
  });

  it('el modo manual se lee de la vista', async () => {
    const { f, sim, hoja } = await abrirHoja(ESCENAS['ronda']);
    try {
      const interruptor = () => hoja()!.querySelector('[role="switch"]')!;
      expect(interruptor().getAttribute('aria-checked')).toBe('false');
      (interruptor() as HTMLButtonElement).click();
      await vi.waitFor(() => {
        f.detectChanges();
        expect(interruptor().getAttribute('aria-checked')).toBe('true');
      });
      expect(sim.estadoActual!.modoManual).toBe(true);
    } finally {
      sim.cerrar();
    }
  });

  it('R-SAL-16: «No molestar 10 min» vive en el grupo Avisos; al activarlo la barra muestra el chip con la cuenta', async () => {
    const { f, el, sim, hoja } = await abrirHoja(ESCENAS['ronda']);
    try {
      expect(hoja()!.textContent).toContain(t.avisosTitulo);
      const interruptor = () => [...hoja()!.querySelectorAll('[role="switch"]')].find((b) => b.textContent?.includes(t.noMolestar)) as HTMLButtonElement;
      expect(interruptor().getAttribute('aria-checked')).toBe('false');
      expect(el.textContent).not.toContain(t.noMolestarEtiqueta);

      interruptor().click();
      await vi.waitFor(() => {
        f.detectChanges();
        expect(interruptor().getAttribute('aria-checked')).toBe('true');
      });
      expect(hoja()!.textContent).toContain(t.noMolestarAyuda);
      expect(el.querySelector('.estado')!.textContent).toContain(t.noMolestarEtiqueta);
      expect(el.querySelector('.estado')!.textContent).toMatch(/\d:\d\d/);

      interruptor().click();
      await vi.waitFor(() => {
        f.detectChanges();
        expect(interruptor().getAttribute('aria-checked')).toBe('false');
      });
      expect(el.querySelector('.estado')!.textContent).not.toContain(t.noMolestarEtiqueta);
    } finally {
      sim.cerrar();
    }
  });

  it('el sonido del tablero se ve y se cambia desde la hoja (D-41)', async () => {
    const { f, sim, hoja } = await abrirHoja(ESCENAS['ronda']);
    try {
      expect(hoja()!.textContent).toContain(t.sonidoTitulo);
      const silencio = [...hoja()!.querySelectorAll('[role="switch"]')].find((b) => b.textContent?.includes(t.sonidoSilencio)) as HTMLButtonElement;
      expect(silencio.getAttribute('aria-checked')).toBe('false');
      silencio.click();
      await vi.waitFor(() => {
        f.detectChanges();
        expect(silencio.getAttribute('aria-checked')).toBe('true');
      });
      expect(sim.estadoActual!.audio).toEqual({ volumen: 70, silenciado: true, musica: true, efectos: true, volumenMusica: 100 });
    } finally {
      sim.cerrar();
    }
  });

  it('el silencio general deshabilita música, efectos y volumen; sin silencio los controla por separado', async () => {
    const { f, sim, hoja } = await abrirHoja(ESCENAS['ronda']);
    try {
      const interruptor = (texto: string) => [...hoja()!.querySelectorAll('[role="switch"]')].find((b) => b.textContent?.includes(texto)) as HTMLButtonElement;
      const volumen = () => hoja()!.querySelector<HTMLInputElement>('#sonido-volumen')!;
      const volumenMusica = () => hoja()!.querySelector<HTMLInputElement>('#sonido-volumen-musica')!;
      expect(interruptor(t.sonidoMusica).disabled).toBe(false);
      expect(interruptor(t.sonidoEfectos).disabled).toBe(false);
      expect(volumen().disabled).toBe(false);
      expect(volumenMusica().disabled).toBe(false);

      interruptor(t.sonidoEfectos).click(); // los efectos se apagan solos, la música sigue
      await vi.waitFor(() => {
        f.detectChanges();
        expect(interruptor(t.sonidoEfectos).getAttribute('aria-checked')).toBe('false');
      });
      expect(sim.estadoActual!.audio).toEqual({ volumen: 70, silenciado: false, musica: true, efectos: false, volumenMusica: 100 });

      interruptor(t.sonidoSilencio).click();
      await vi.waitFor(() => {
        f.detectChanges();
        expect(interruptor(t.sonidoMusica).disabled).toBe(true);
      });
      expect(interruptor(t.sonidoEfectos).disabled).toBe(true);
      expect(volumen().disabled).toBe(true);
      expect(volumenMusica().disabled).toBe(true);
      // Lo que estaba prendido o apagado se conserva para cuando se quite el silencio.
      expect(interruptor(t.sonidoMusica).getAttribute('aria-checked')).toBe('true');
      expect(interruptor(t.sonidoEfectos).getAttribute('aria-checked')).toBe('false');
    } finally {
      sim.cerrar();
    }
  });

  it('D-51: la música y los efectos tienen barras separadas y cada una manda solo su volumen', async () => {
    const { f, sim, hoja } = await abrirHoja(ESCENAS['ronda']);
    try {
      expect(hoja()!.textContent).toContain(t.sonidoVolumenMusica);
      expect(hoja()!.textContent).toContain(t.sonidoVolumenEfectos);
      const mover = (id: string, valor: string) => {
        const barra = hoja()!.querySelector<HTMLInputElement>(id)!;
        barra.value = valor;
        barra.dispatchEvent(new Event('change'));
      };
      mover('#sonido-volumen-musica', '30');
      await vi.waitFor(() => expect(sim.estadoActual!.audio).toEqual({ volumen: 70, silenciado: false, musica: true, efectos: true, volumenMusica: 30 }));
      f.detectChanges();
      mover('#sonido-volumen', '55');
      await vi.waitFor(() => expect(sim.estadoActual!.audio).toEqual({ volumen: 55, silenciado: false, musica: true, efectos: true, volumenMusica: 30 }));
    } finally {
      sim.cerrar();
    }
  });

  it('D-51: el estado del tablero sale verde si está conectado con sonido y rojo si no', async () => {
    const { f, sim, hoja } = await abrirHoja(ESCENAS['ronda']);
    try {
      const estado = (cual: string) => hoja()!.querySelector<HTMLElement>(`[data-estado="${cual}"]`)!;
      expect(estado('tablero').textContent).toContain(t.tableroConectado);
      expect(estado('tablero').classList).toContain('ok');
      expect(estado('sonido').textContent).toContain(t.sonidoSinActivar);
      expect(estado('sonido').classList).toContain('mal');

      sim.informarSonido(true);
      await vi.waitFor(() => {
        f.detectChanges();
        expect(estado('sonido').textContent).toContain(t.sonidoActivo);
      });
      expect(estado('sonido').classList).toContain('ok');
    } finally {
      sim.cerrar();
    }
  });

  it('terminar pide mantener pulsado', async () => {
    const { f, sim, hoja } = await abrirHoja(ESCENAS['ronda']);
    try {
      const terminar = [...hoja()!.querySelectorAll('button')].find((b) => b.textContent?.includes(t.terminar))!;
      terminar.click();
      f.detectChanges();
      expect(hoja()!.querySelector('app-boton-mantener')?.textContent).toContain(t.mantenerTerminar);
    } finally {
      sim.cerrar();
    }
  });

  it('explica el modo manual en la hoja', async () => {
    const { sim, hoja } = await abrirHoja(ESCENAS['ronda']);
    try {
      expect(hoja()!.textContent).toContain(t.modoManualAyuda);
    } finally {
      sim.cerrar();
    }
  });
});
