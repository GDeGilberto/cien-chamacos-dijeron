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
  ESCENAS['ronda'], ESCENAS['x'], ESCENAS['robo'], ESCENAS['fin'], ESCENAS['reparto'],
  'desempate', 'desempate-cara', 'sorteo', 'elige-control', 'pausa', 'ganador',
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

describe('Tablero en EligeControl (H-02)', () => {
  it('dice que el staff elige, sin aviso del servidor (sale de la vista)', async () => {
    const sim = simuladorEn('elige-control');
    try {
      const { el } = await montarPantalla(PantallaTablero, sim);
      expect((sim.vista('Tablero').payload as VistaTablero).aviso).toBeNull();
      expect(el.textContent).toContain(TEXTOS.tablero.eligeControl);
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
