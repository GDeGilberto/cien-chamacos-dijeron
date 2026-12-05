import { SobreVista, VistaStaff, VistaTablero } from '../contratos';
import { nuevoCommandId } from '../uuid';
import { GUION_DEMO, PARTIDA_EJEMPLO, SimuladorJuego } from './simulador';

function staff(sim: SimuladorJuego): VistaStaff {
  return sim.vista('Staff').payload as VistaStaff;
}
function tablero(sim: SimuladorJuego): VistaTablero {
  return sim.vista('Tablero').payload as VistaTablero;
}

describe('SimuladorJuego', () => {
  let sim: SimuladorJuego;
  beforeEach(() => {
    sim = new SimuladorJuego();
    sim.crearPartida(PARTIDA_EJEMPLO, 'p1');
  });
  afterEach(() => sim.cerrar());

  const mandar = (tipo: string, payload: object = {}, commandId = nuevoCommandId()) =>
    sim.enviar({ tipo: tipo as never, payload: payload as never, commandId, turnoId: staff(sim).comun.turnoId });

  it('EMPEZAR deja la pantalla de reglas (ronda 0) y SIGUIENTE abre la ronda 1', async () => {
    expect(staff(sim).comun.ronda).toBeNull();
    expect(staff(sim).comandosPermitidos).toContain('EmpezarPartida');
    await mandar('EmpezarPartida');
    expect(staff(sim).comun.fase).toBe('Preparando');
    expect(staff(sim).comun.ronda?.numero).toBe(0);
    expect(staff(sim).comandosPermitidos).toContain('SiguienteRonda');
    await mandar('SiguienteRonda');
    expect(staff(sim).comun.fase).toBe('CaraACara');
    expect(staff(sim).comun.ronda?.numero).toBe(1);
  });

  it('recorre el guion de ejemplo hasta la ronda 2 con el marcador correcto', async () => {
    for (const [tipo, payload] of GUION_DEMO) {
      const r = await mandar(tipo, payload ?? {});
      expect(r.aceptado, tipo).toBe(true);
    }
    const c = staff(sim).comun;
    expect(c.ronda?.numero).toBe(2);
    // Ronda 1: PONCHE 24 (cara a cara) + TAMALES 30 = 54; robo fallido => Tamaleros se llevan 54.
    expect(c.a.puntos).toBe(54);
    expect(c.b.puntos).toBe(0);
  });

  it('el tablero nunca recibe texto ni puntos de una respuesta sin revelar', async () => {
    const vistos: SobreVista[] = [];
    sim.suscribir({ vista: (s) => s.tipo === 'Tablero' && vistos.push(s), aviso: () => undefined, estado: () => undefined });
    for (const [tipo, payload] of GUION_DEMO.slice(0, 15)) await mandar(tipo, payload ?? {});
    for (const s of vistos) {
      for (const c of (s.payload as VistaTablero).casillas) {
        if (!c.revelada) expect([c.texto, c.puntos]).toEqual([null, null]);
      }
    }
    for (const [tipo, payload] of GUION_DEMO.slice(15)) await mandar(tipo, payload ?? {});
    expect(vistos.length).toBeGreaterThan(10);
    for (const s of vistos) {
      for (const c of (s.payload as VistaTablero).casillas) {
        // Sin revelar: nada, salvo las que se destapan al cerrar la ronda (texto y 0 puntos, R-BAN-03).
        if (!c.revelada && c.texto !== null) expect(c.puntos).toBe(0);
        if (!c.revelada && c.texto === null) expect(c.puntos).toBeNull();
      }
    }
  });

  it('al cerrar la ronda el tablero recibe las restantes con texto y 0 puntos (R-BAN-03)', async () => {
    for (const [tipo, payload] of GUION_DEMO.slice(0, 16)) await mandar(tipo, payload ?? {});
    const restantes = tablero(sim).casillas.filter((c) => !c.revelada);
    expect(restantes.length).toBe(4);
    for (const c of restantes) {
      expect(c.texto).not.toBeNull();
      expect(c.puntos).toBe(0);
    }
  });

  it('cada vista trae la época del servidor', () => {
    expect(sim.vista('Tablero').epoca).toBe(sim.epoca);
  });

  it('la pregunta no llega al tablero hasta que alguien gana el botón', async () => {
    await mandar('EmpezarPartida');
    await mandar('SiguienteRonda');
    expect(tablero(sim).pregunta).toBeNull();
    expect(staff(sim).pregunta?.texto).toContain('posada');
    await mandar('MarcarPrimero', { equipo: 'A' });
    expect(tablero(sim).pregunta?.texto).toContain('posada');
  });

  it('un commandId repetido devuelve el mismo resultado sin aplicar dos veces', async () => {
    await mandar('EmpezarPartida');
    await mandar('SiguienteRonda');
    await mandar('MarcarPrimero', { equipo: 'A' });
    const id = nuevoCommandId();
    const turno = staff(sim).comun.turnoId;
    const sobre = { tipo: 'ResponderCara' as const, payload: { numero: 2 }, commandId: id, turnoId: turno };
    const r1 = await sim.enviar(sobre);
    const version = sim.estadoActual!.version;
    const r2 = await sim.enviar(sobre);
    expect(r2).toEqual(r1);
    expect(sim.estadoActual!.version).toBe(version);
  });

  it('rechaza con TurnoObsoleto un comando con turnoId viejo', async () => {
    await mandar('EmpezarPartida');
    const viejo = staff(sim).comun.turnoId;
    await mandar('SiguienteRonda');
    const r = await sim.enviar({ tipo: 'MarcarPrimero', payload: { equipo: 'A' }, commandId: nuevoCommandId(), turnoId: viejo });
    expect(r.rechazo?.codigo).toBe('TurnoObsoleto');
  });

  it('rechaza con EstadoInvalido lo que no está en comandosPermitidos', async () => {
    const r = await mandar('MarcarX');
    expect(r.rechazo?.codigo).toBe('EstadoInvalido');
  });

});
