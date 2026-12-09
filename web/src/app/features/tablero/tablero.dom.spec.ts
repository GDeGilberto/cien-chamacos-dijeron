import { VistaStaff, VistaTablero } from '../../core/contratos';
import { TEXTOS } from '../../core/textos';
import { ESCENAS } from '../../core/simulador/simulador';
import { montarPantalla, simuladorEn } from '../../pantallas.testing';
import { PantallaTablero } from './tablero';

/** Palabra completa, sin importar mayúsculas: "POZOLE" no debe casar con "POZOLERAS". */
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, (m) => '\\' + m);
const aparece = (texto: string, palabra: string) =>
  new RegExp(String.raw`(^|[^\p{L}])` + escapar(palabra) + String.raw`([^\p{L}]|$)`, 'iu').test(texto);

const ESCENAS_TABLERO: (number | string)[] = [
  ESCENAS['bienvenida'], ESCENAS['reglas'], ESCENAS['cara'], ESCENAS['responde'], ESCENAS['rival'], ESCENAS['control'],
  ESCENAS['ronda'], ESCENAS['x'], ESCENAS['robo'], ESCENAS['fin'], ESCENAS['reparto'], ESCENAS['fin-completo'],
  'desempate', 'desempate-cara', 'sorteo', 'muerte-subita', 'pausa', 'ganador',
];

describe('Tablero en el DOM: nunca muestra respuestas sin revelar (ADR 0009)', () => {
  for (const escena of ESCENAS_TABLERO) {
    it(`escena ${escena}`, async () => {
      const sim = simuladorEn(escena);
      try {
        const { el } = await montarPantalla(PantallaTablero, sim);
        const texto = el.textContent ?? '';
        const staff = sim.vista('Staff').payload as VistaStaff;
        const tablero = sim.vista('Tablero').payload as VistaTablero;
        for (const c of staff.casillas) {
          const enTablero = tablero.casillas.find((x) => x.numero === c.numero)!;
          const visible = enTablero.revelada || enTablero.texto !== null;
          if (!visible) expect(aparece(texto, c.texto!), `${c.texto} en la escena ${escena}`).toBe(false);
        }
        // Sanidad: en la ronda en juego (P-TAB-14), las reveladas sí se ven.
        if (tablero.comun.fase === 'Control' && !tablero.comun.pausa) {
          for (const c of tablero.casillas.filter((x) => x.revelada)) expect(aparece(texto, c.texto!)).toBe(true);
        }
      } finally {
        sim.cerrar();
      }
    });
  }
});

describe('Tablero en la muerte súbita (R-CAC-13)', () => {
  it('dice MUERTE SÚBITA, quién responde y no muestra ciclos', async () => {
    const sim = simuladorEn('muerte-subita');
    try {
      const { el } = await montarPantalla(PantallaTablero, sim);
      expect(el.textContent).toContain(TEXTOS.tablero.muerteSubita);
      expect(el.textContent).toContain(TEXTOS.tablero.vs);
      expect(el.textContent).toContain('RESPONDE');
      expect(el.textContent).not.toContain('CICLO');
    } finally {
      sim.cerrar();
    }
  });
});

describe('Tablero en el Sorteo (H-04)', () => {
  it('dice que el staff lanza la moneda (sale del aviso "¡Volado!" del servidor)', async () => {
    const sim = simuladorEn('sorteo');
    try {
      const { el } = await montarPantalla(PantallaTablero, sim);
      expect((sim.vista('Tablero').payload as VistaTablero).aviso).toContain('¡Volado');
      expect(el.textContent).toContain(TEXTOS.tablero.sorteo);
    } finally {
      sim.cerrar();
    }
  });
});

describe('Aviso de Deshacer en el tablero (H-03, R-DSH-04)', () => {
  it('dice "Se deshizo la última acción" y lo quita a los 3 s', async () => {
    const sim = simuladorEn(ESCENAS['ronda']);
    try {
      const { f, el } = await montarPantalla(PantallaTablero, sim);
      const turnoId = (sim.vista('Staff').payload as VistaStaff).comun.turnoId;
      expect((await sim.enviar({ tipo: 'Deshacer', commandId: 'd1', turnoId, payload: {} })).aceptado).toBe(true);
      const letrero = () => {
        f.detectChanges();
        return el.querySelector('.aviso-abajo')?.textContent ?? '';
      };
      await vi.waitFor(() => expect(letrero()).toContain(TEXTOS.tablero.seDeshizo));
      expect((sim.vista('Tablero').payload as VistaTablero).aviso).toBe(TEXTOS.tablero.seDeshizo);
      await vi.waitFor(() => expect(letrero()).not.toContain(TEXTOS.tablero.seDeshizo), { timeout: 4000 });
    } finally {
      sim.cerrar();
    }
  });
});

describe('Pantalla Reglas del tablero (D-28)', () => {
  it('muestra el título, las cuatro reglas clave y los equipos', async () => {
    const sim = simuladorEn(ESCENAS['reglas']);
    try {
      const { el } = await montarPantalla(PantallaTablero, sim);
      const texto = el.textContent ?? '';
      expect(texto).toContain(TEXTOS.tablero.reglasTitulo);
      for (const r of TEXTOS.tablero.reglas) {
        expect(texto).toContain(r.titulo);
        expect(texto).toContain(r.texto);
      }
      expect(el.querySelectorAll('app-reglas-tablero li').length).toBe(TEXTOS.tablero.reglas.length);
    } finally {
      sim.cerrar();
    }
  });
});

describe('Tablero en modo manual (R-GEN-04)', () => {
  for (const escena of [ESCENAS['responde'], ESCENAS['control'], ESCENAS['ronda'], ESCENAS['robo']]) {
    it(`escena ${escena}: no muestra ningún reloj`, async () => {
      const sim = simuladorEn(escena);
      try {
        const turnoId = (sim.vista('Staff').payload as VistaStaff).comun.turnoId;
        expect((await sim.enviar({ tipo: 'CambiarModoManual', commandId: 'm1', turnoId, payload: { activo: true } })).aceptado).toBe(true);
        const { f, el } = await montarPantalla(PantallaTablero, sim);
        f.detectChanges();
        expect((sim.vista('Tablero').payload as VistaTablero).comun.modoManual).toBe(true);
        expect(el.querySelector('app-reloj, [role="timer"]')).toBeNull();
      } finally {
        sim.cerrar();
      }
    });
  }
});

describe('X de un fallo en el tablero (D-39)', () => {
  const mandar = (sim: ReturnType<typeof simuladorEn>, tipo: string, payload: object = {}) =>
    sim.enviar({ tipo: tipo as never, payload: payload as never, commandId: `c-${Math.random()}`, turnoId: (sim.vista('Staff').payload as VistaStaff).comun.turnoId });
  const x = (el: HTMLElement) => el.querySelector('app-fallo-tablero');

  it('robo fallado: sale la X con el equipo que falló aunque la fase ya sea fin de ronda, y se quita sola', async () => {
    const sim = simuladorEn(ESCENAS['robo']);
    try {
      const { f, el } = await montarPantalla(PantallaTablero, sim);
      expect(x(el)).toBeNull();
      await mandar(sim, 'ResponderRobo', { numero: null });
      await vi.waitFor(() => {
        f.detectChanges();
        expect(x(el)).not.toBeNull();
      });
      expect(x(el)!.getAttribute('data-tipo')).toBe('Robo');
      expect(x(el)!.textContent).toContain(TEXTOS.tablero.roboFallado);
      expect(x(el)!.textContent).toContain('Las Pozoleras');
      expect((sim.vista('Tablero').payload as VistaTablero).comun.fase).toBe('FinRonda');
      await vi.waitFor(
        () => {
          f.detectChanges();
          expect(x(el)).toBeNull();
        },
        { timeout: 4000 },
      );
    } finally {
      sim.cerrar();
    }
  });

  it('cara a cara: "No está" muestra la X del equipo que respondió', async () => {
    const sim = simuladorEn(ESCENAS['responde']);
    try {
      const { f, el } = await montarPantalla(PantallaTablero, sim);
      expect(x(el)).toBeNull();
      await mandar(sim, 'ResponderCara', { numero: null });
      await vi.waitFor(() => {
        f.detectChanges();
        expect(x(el)).not.toBeNull();
      });
      expect(x(el)!.getAttribute('data-tipo')).toBe('CaraACara');
      expect(x(el)!.textContent).toContain(TEXTOS.tablero.noEstaX);
    } finally {
      sim.cerrar();
    }
  });

  it('un fallo que ya estaba en la primera vista no se anima (reconexión)', async () => {
    const sim = simuladorEn(ESCENAS['fin']); // ya hay un robo fallado en la vista
    try {
      expect((sim.vista('Tablero').payload as VistaTablero).fallo?.tipo).toBe('Robo');
      const { f, el } = await montarPantalla(PantallaTablero, sim);
      f.detectChanges();
      expect(x(el)).toBeNull();
    } finally {
      sim.cerrar();
    }
  });

  it('la X de turno sigue en su pantalla y no se duplica con la del fallo', async () => {
    const turno = simuladorEn(ESCENAS['ronda']);
    try {
      const { f, el } = await montarPantalla(PantallaTablero, turno);
      await mandar(turno, 'MarcarX');
      await vi.waitFor(() => {
        f.detectChanges();
        expect(el.querySelector('.velo-x')).not.toBeNull();
      });
      expect(x(el)).toBeNull();
    } finally {
      turno.cerrar();
    }
  });
});
