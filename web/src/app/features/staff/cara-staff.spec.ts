import { VistaTablero } from '../../core/contratos';
import { TEXTOS } from '../../core/textos';
import { ESCENAS, SimuladorJuego } from '../../core/simulador/simulador';
import { montarPantalla, simuladorEn } from '../../pantallas.testing';
import { PantallaStaff } from './staff';

const tablero = (sim: SimuladorJuego) => sim.vista('Tablero').payload as VistaTablero;

describe('CaraStaff: paso responde', () => {
  it('muestra la pregunta siempre visible y las tarjetas de equipo: TURNO para el que contesta y ESPERA para el otro', async () => {
    const sim = simuladorEn(ESCENAS['responde']);
    const { el, conexion } = await montarPantalla(PantallaStaff, sim);
    try {
      const texto = conexion.vista<'Staff'>()!.pregunta?.texto ?? '';
      expect(texto).not.toBe('');
      expect(el.querySelector('app-lista-respuestas')).not.toBeNull();
      expect(el.querySelector('app-cabecera-staff .pregunta')!.textContent).toContain(texto);
      const primero = conexion.vista<'Staff'>()!.comun.primeroEnCara!;
      const otro = primero === 'A' ? 'B' : 'A';
      expect(el.querySelector(`app-marcador.equipo-${primero}`)!.classList).toContain('turno');
      expect(el.querySelector(`app-marcador.equipo-${primero}`)!.textContent).toContain('TURNO');
      expect(el.querySelector(`app-marcador.equipo-${otro}`)!.classList).toContain('atenuado');
      expect(el.querySelector(`app-marcador.equipo-${otro}`)!.textContent).toContain('ESPERA');
      expect(el.textContent).not.toContain('PRESIONÓ PRIMERO');
      expect(el.textContent).not.toContain('SOLO TÚ');
    } finally {
      sim.cerrar();
    }
  });

  it('cuando contesta el rival, el TURNO pasa a su tarjeta y ya no hay tarjeta «dijo» ni «ahora contesta»', async () => {
    const sim = simuladorEn(ESCENAS['rival']);
    const { el, conexion } = await montarPantalla(PantallaStaff, sim);
    try {
      const primero = conexion.vista<'Staff'>()!.comun.primeroEnCara!;
      const rival = primero === 'A' ? 'B' : 'A';
      expect(el.querySelector(`app-marcador.equipo-${rival}`)!.classList).toContain('turno');
      expect(el.querySelector(`app-marcador.equipo-${primero}`)!.classList).toContain('atenuado');
      expect(el.textContent).not.toContain('AHORA CONTESTA');
      expect(el.textContent).not.toContain('DIJO');
    } finally {
      sim.cerrar();
    }
  });

  it('tras el «No está» del que ganó el botón, el TURNO pasa al rival aunque no haya nada revelado', async () => {
    const sim = simuladorEn(ESCENAS['responde']);
    const { f, el, conexion } = await montarPantalla(PantallaStaff, sim);
    try {
      const primero = conexion.vista<'Staff'>()!.comun.primeroEnCara!;
      const rival = primero === 'A' ? 'B' : 'A';
      const noEsta = [...el.querySelectorAll<HTMLElement>('app-boton-staff')].find((b) => b.textContent?.includes(TEXTOS.staff.noEsta))!;
      noEsta.querySelector('button')!.click();
      await vi.waitFor(() => {
        f.detectChanges();
        expect(el.querySelector(`app-marcador.equipo-${rival}`)!.classList).toContain('turno');
      });
      expect(el.querySelector(`app-marcador.equipo-${primero}`)!.classList).toContain('atenuado');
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

describe('CaraStaff: muerte súbita (P-STF-54 y 55)', () => {
  it('el título dice MUERTE SÚBITA, no hay chip de ciclo ni Otra vez, y el TURNO es de quien habla', async () => {
    const sim = simuladorEn('muerte-subita');
    const { el, conexion } = await montarPantalla(PantallaStaff, sim);
    try {
      const ms = conexion.vista<'Staff'>()!.comun.muerteSubita!;
      expect(ms.habla).toBe('A');
      expect(ms.deCiclos).toBeNull();
      expect(el.querySelector('h1')!.textContent).toContain(TEXTOS.staff.muerteSubita);
      expect(el.textContent).not.toContain('CICLO');
      expect(el.textContent).toContain('MUERTE SÚBITA · RESPONDE');
      expect(el.textContent).toContain(TEXTOS.staff.muerteSubitaAyuda);
      expect(el.textContent).not.toContain(TEXTOS.staff.reiniciar);
      expect(el.textContent).not.toContain(TEXTOS.staff.repetidaAyuda);
      expect(el.querySelector('app-marcador.equipo-A')!.classList).toContain('turno');
      expect(el.querySelector('app-marcador.equipo-B')!.classList).toContain('atenuado');
    } finally {
      sim.cerrar();
    }
  });

  it('un «No está» pasa el turno al otro equipo y no marca X', async () => {
    const sim = simuladorEn('muerte-subita');
    const { f, el, conexion } = await montarPantalla(PantallaStaff, sim);
    try {
      await conexion.enviar('ResponderCara', { numero: null });
      await vi.waitFor(() => {
        f.detectChanges();
        expect(conexion.vista<'Staff'>()!.comun.muerteSubita!.habla).toBe('B');
        expect(el.querySelector('app-marcador.equipo-B')!.classList).toContain('turno');
      });
      expect(conexion.vista<'Staff'>()!.comun.xs).toBe(0);
    } finally {
      sim.cerrar();
    }
  });
});

describe('CaraStaff: ¿cambiamos de pregunta? tras 3 ciclos (R-CAC-15, D-52)', () => {
  const botones = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('.modal app-boton-staff button')];
  const boton = (el: HTMLElement, texto: string) => botones(el).find((b) => b.textContent?.includes(texto));

  async function hastaElAviso() {
    const sim = simuladorEn('muerte-subita'); // el duelo ya falló: 2 intentos
    const pantalla = await montarPantalla(PantallaStaff, sim);
    for (let i = 0; i < 6; i++) await pantalla.conexion.enviar('ResponderCara', { numero: null }); // 3 ciclos
    await vi.waitFor(() => {
      pantalla.f.detectChanges();
      expect(pantalla.conexion.vista<'Staff'>()!.cambioPreguntaPendiente).toBe(true);
    });
    return { sim, ...pantalla };
  }

  it('antes de 3 ciclos no hay modal', async () => {
    const sim = simuladorEn('muerte-subita');
    const { f, el, conexion } = await montarPantalla(PantallaStaff, sim);
    try {
      for (let i = 0; i < 4; i++) await conexion.enviar('ResponderCara', { numero: null });
      f.detectChanges();
      expect(el.querySelector('.modal')).toBeNull();
      expect(conexion.vista<'Staff'>()!.cambioPreguntaPendiente).toBe(false);
    } finally {
      sim.cerrar();
    }
  });

  it('tras 3 ciclos sin acierto sale el modal con los dos botones y no hay respuestas que tocar', async () => {
    const { sim, f, el, conexion } = await hastaElAviso();
    try {
      f.detectChanges();
      expect(el.querySelector('.modal')!.textContent).toContain(TEXTOS.staff.cambioPreguntaTitulo);
      expect(boton(el, TEXTOS.staff.cambioPreguntaSi)).toBeDefined();
      expect(boton(el, TEXTOS.staff.seguirConEsta)).toBeDefined();
      expect(conexion.vista<'Staff'>()!.comandosPermitidos).not.toContain('ResponderCara');
      expect(el.textContent).not.toContain(TEXTOS.staff.quienFuePrimero);
    } finally {
      sim.cerrar();
    }
  });

  it('«Seguir con esta» cierra el modal, conserva la pregunta y vuelve a preguntar 3 ciclos después', async () => {
    const { sim, f, el, conexion } = await hastaElAviso();
    try {
      const pregunta = conexion.vista<'Staff'>()!.pregunta!.texto;
      f.detectChanges();
      boton(el, TEXTOS.staff.seguirConEsta)!.click();
      await vi.waitFor(() => {
        f.detectChanges();
        expect(el.querySelector('.modal')).toBeNull();
      });
      expect(conexion.vista<'Staff'>()!.pregunta!.texto).toBe(pregunta);
      expect(conexion.vista<'Staff'>()!.comandosPermitidos).toContain('ResponderCara');
      for (let i = 0; i < 6; i++) await conexion.enviar('ResponderCara', { numero: null });
      await vi.waitFor(() => {
        f.detectChanges();
        expect(el.querySelector('.modal')!.textContent).toContain(TEXTOS.staff.cambioPreguntaTitulo);
      });
    } finally {
      sim.cerrar();
    }
  });

  it('«Sí, cambiar pregunta» abre un reemplazo con botones nuevos', async () => {
    const { sim, f, el, conexion } = await hastaElAviso();
    try {
      const pregunta = conexion.vista<'Staff'>()!.pregunta!.texto;
      f.detectChanges();
      boton(el, TEXTOS.staff.cambioPreguntaSi)!.click();
      await vi.waitFor(() => {
        f.detectChanges();
        expect(el.querySelector('.modal')).toBeNull();
        expect(conexion.vista<'Staff'>()!.comandosPermitidos).toContain('MarcarPrimero');
      });
      expect(conexion.vista<'Staff'>()!.pregunta!.texto).not.toBe(pregunta);
      expect(conexion.vista<'Staff'>()!.comun.muerteSubita).toBeNull();
    } finally {
      sim.cerrar();
    }
  });
});

describe('Toast de control al terminar el cara a cara', () => {
  const textoToast = (el: HTMLElement) => el.querySelector('app-aviso.t-Control')?.textContent?.replace(/\s+/g, ' ').trim() ?? null;

  it('al acertar en la muerte súbita sale «SE QUEDAN CON EL CONTROL» con el nombre del equipo y no estaba antes', async () => {
    const sim = simuladorEn('muerte-subita');
    const { f, el, conexion } = await montarPantalla(PantallaStaff, sim);
    try {
      expect(textoToast(el)).toBeNull(); // no sale por cargar la pantalla
      const comun = () => conexion.vista<'Staff'>()!.comun;
      expect(comun().fase).toBe('CaraACara');
      const nombreA = comun().a.nombre;
      await conexion.enviar('ResponderCara', { numero: 1 }); // habla A (Luis) y acierta
      await vi.waitFor(() => {
        f.detectChanges();
        expect(comun().fase).toBe('Control');
        expect(textoToast(el)).toContain(`${nombreA.toUpperCase()} SE QUEDAN CON EL CONTROL`);
      });
    } finally {
      sim.cerrar();
    }
  });

  it('si se carga la pantalla con la ronda ya en juego no sale el toast', async () => {
    const sim = simuladorEn(ESCENAS['ronda']);
    const { el } = await montarPantalla(PantallaStaff, sim);
    try {
      expect(textoToast(el)).toBeNull();
    } finally {
      sim.cerrar();
    }
  });
});
