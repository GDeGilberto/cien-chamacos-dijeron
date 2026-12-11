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
    for (const [tipo, payload] of GUION_DEMO.slice(0, 13)) await mandar(tipo, payload ?? {});
    for (const s of vistos) {
      for (const c of (s.payload as VistaTablero).casillas) {
        if (!c.revelada) expect([c.texto, c.puntos]).toEqual([null, null]);
      }
    }
    for (const [tipo, payload] of GUION_DEMO.slice(13)) await mandar(tipo, payload ?? {});
    expect(vistos.length).toBeGreaterThan(10);
    for (const s of vistos) {
      for (const c of (s.payload as VistaTablero).casillas) {
        // Sin revelar: nada, salvo las que se destapan al cerrar la ronda (texto y 0 puntos, R-BAN-03).
        if (!c.revelada && c.texto !== null) expect(c.puntos).toBe(0);
        if (!c.revelada && c.texto === null) expect(c.puntos).toBeNull();
      }
    }
  });

  it('al cerrar la ronda las restantes siguen ocultas hasta que el staff las muestra (R-BAN-03, D-38)', async () => {
    for (const [tipo, payload] of GUION_DEMO.slice(0, 14)) await mandar(tipo, payload ?? {});
    const ocultas = () => tablero(sim).casillas.filter((c) => !c.revelada);
    expect(ocultas().length).toBe(4);
    for (const c of ocultas()) expect([c.texto, c.puntos]).toEqual([null, null]);
    expect(staff(sim).restantesPorMostrar.length).toBe(4);
    expect(staff(sim).comandosPermitidos).not.toContain('SiguienteRonda');
    expect(staff(sim).comandosPermitidos).toContain('RevelarRestantes');
    expect((await mandar('SiguienteRonda')).rechazo?.codigo).toBe('EstadoInvalido');

    const turno = staff(sim).comun.turnoId;
    const [primera] = staff(sim).restantesPorMostrar;
    expect((await mandar('RevelarRestante', { numero: primera })).aceptado).toBe(true);
    expect(staff(sim).comun.turnoId).toBe(turno); // no cambia el turno (D-38)
    const mostrada = tablero(sim).casillas.find((c) => c.numero === primera)!;
    expect(mostrada.revelada).toBe(false);
    expect(mostrada.texto).not.toBeNull();
    expect(mostrada.puntos).toBe(0);
    expect(ocultas().filter((c) => c.texto === null).length).toBe(3);
    expect((await mandar('RevelarRestante', { numero: primera })).rechazo?.codigo).toBe('DatosInvalidos');

    expect((await mandar('RevelarRestantes')).aceptado).toBe(true);
    expect(staff(sim).restantesPorMostrar).toEqual([]);
    for (const c of ocultas()) expect(c.puntos).toBe(0);
    expect(staff(sim).comandosPermitidos).toContain('SiguienteRonda');
    expect(staff(sim).comun.a.puntos).toBe(54); // lo que faltó no cambia el marcador
  });

  it('el audio del staff llega a la vista del tablero sin gastar turno ni deshacer (D-41)', async () => {
    for (const [tipo, payload] of GUION_DEMO.slice(0, 6)) await mandar(tipo, payload ?? {});
    expect(tablero(sim).audio).toBeNull();
    expect(staff(sim).audio).toEqual({ volumen: 70, silenciado: false, musica: true, efectos: true, volumenMusica: 100 });
    const antes = staff(sim);

    const r = await mandar('AjustarAudio', { volumen: 25, silenciado: true, musica: false, efectos: false, volumenMusica: 40 });

    expect(r.aceptado).toBe(true);
    expect(tablero(sim).audio).toEqual({ volumen: 25, silenciado: true, musica: false, efectos: false, volumenMusica: 40 });
    expect(staff(sim).audio).toEqual({ volumen: 25, silenciado: true, musica: false, efectos: false, volumenMusica: 40 });
    expect(staff(sim).comun.turnoId).toBe(antes.comun.turnoId);
    expect(staff(sim).puedeDeshacer).toBe(antes.puedeDeshacer);
    expect((await mandar('AjustarAudio', { volumen: 101, silenciado: false, musica: true, efectos: true, volumenMusica: 100 })).aceptado).toBe(false);
    expect((await mandar('AjustarAudio', { volumen: 50, silenciado: false, musica: true, efectos: true, volumenMusica: 101 })).aceptado).toBe(false);
  });

  it('RevelarRestante con el mismo commandId se aplica una sola vez', async () => {
    for (const [tipo, payload] of GUION_DEMO.slice(0, 14)) await mandar(tipo, payload ?? {});
    const [n] = staff(sim).restantesPorMostrar;
    const id = nuevoCommandId();
    const r1 = await mandar('RevelarRestante', { numero: n }, id);
    const version = sim.estadoActual!.version;
    expect(await mandar('RevelarRestante', { numero: n }, id)).toEqual(r1);
    expect(sim.estadoActual!.version).toBe(version);
  });

  it('si no faltó ninguna respuesta, la siguiente ronda está habilitada y no hay nada que mostrar', async () => {
    for (const [tipo, payload] of GUION_DEMO.slice(0, 14)) await mandar(tipo, payload ?? {});
    await mandar('RevelarRestantes');
    expect((await mandar('RevelarRestantes')).rechazo?.codigo).toBe('EstadoInvalido');
    expect(staff(sim).restantesPorMostrar).toEqual([]);
  });

  it('deshacer el cierre de la ronda vuelve a ocultar lo ya mostrado', async () => {
    for (const [tipo, payload] of GUION_DEMO.slice(0, 14)) await mandar(tipo, payload ?? {});
    await mandar('RevelarRestantes');
    expect(staff(sim).puedeDeshacer).toBe(true);
    await mandar('Deshacer');
    expect(staff(sim).comun.fase).toBe('Robo');
    expect(tablero(sim).casillas.filter((c) => !c.revelada).every((c) => c.texto === null)).toBe(true);
  });

  it('la señal de fallo del tablero lleva id que crece, tipo y equipo (D-39)', async () => {
    expect(tablero(sim).fallo).toBeNull();
    for (const [tipo, payload] of GUION_DEMO.slice(0, 5)) await mandar(tipo, payload ?? {}); // ... el rival dice "No está"
    expect(tablero(sim).fallo).toEqual({ id: 1, tipo: 'CaraACara', equipo: 'B' });
    for (const [tipo, payload] of GUION_DEMO.slice(5, 9)) await mandar(tipo, payload ?? {}); // una X de turno
    expect(tablero(sim).fallo).toEqual({ id: 2, tipo: 'Turno', equipo: 'A' });
    for (const [tipo, payload] of GUION_DEMO.slice(9, 14)) await mandar(tipo, payload ?? {}); // 2 X más y robo fallado
    expect(tablero(sim).fallo).toEqual({ id: 5, tipo: 'Robo', equipo: 'B' });
    expect(tablero(sim).comun.fase).toBe('FinRonda');
  });

  it('deshacer no reutiliza el id del fallo y la ronda nueva lo limpia', async () => {
    for (const [tipo, payload] of GUION_DEMO.slice(0, 9)) await mandar(tipo, payload ?? {});
    const id = tablero(sim).fallo!.id;
    await mandar('Deshacer');
    expect(tablero(sim).fallo?.id).toBe(id);
    await mandar('MarcarX');
    expect(tablero(sim).fallo!.id).toBeGreaterThan(id);
    for (const [tipo, payload] of GUION_DEMO.slice(9)) await mandar(tipo, payload ?? {});
    expect(tablero(sim).fallo).toBeNull();
  });

  describe('muerte súbita (R-CAC-13, D-46)', () => {
    /** Ronda 1 abierta; A gana el botón y los dos fallan. */
    const hastaMuerteSubita = async () => {
      await mandar('EmpezarPartida');
      await mandar('SiguienteRonda');
      await mandar('MarcarPrimero', { equipo: 'A' });
      await mandar('ResponderCara', { numero: null });
      await mandar('ResponderCara', { numero: null });
    };

    it('si fallan los dos no hay ciclo nuevo: sigue la misma pregunta y habla A, y alternan', async () => {
      await hastaMuerteSubita();
      const comun = () => staff(sim).comun;
      expect(comun().muerteSubita).toEqual({ habla: 'A', ciclo: 1, deCiclos: null });
      expect(comun().ciclo).toBe(1);
      expect(staff(sim).comandosPermitidos).toContain('ResponderCara');
      expect(staff(sim).comandosPermitidos).not.toContain('OtraVez');
      expect(staff(sim).comandosPermitidos).not.toContain('RepetidaCara');
      const pregunta = staff(sim).pregunta!.texto;

      await mandar('ResponderCara', { numero: null });
      expect(comun().muerteSubita!.habla).toBe('B');
      await mandar('ResponderCara', { numero: null });
      expect(comun().muerteSubita).toEqual({ habla: 'A', ciclo: 2, deCiclos: null });
      expect(staff(sim).pregunta!.texto).toBe(pregunta);
      expect(comun().xs).toBe(0);
    });

    it('el primero en acertar se lleva el control y su respuesta suma al banco', async () => {
      await hastaMuerteSubita();
      await mandar('ResponderCara', { numero: null }); // A falla, le toca a B
      await mandar('ResponderCara', { numero: 2 });
      expect(staff(sim).comun.fase).toBe('Control');
      expect(staff(sim).comun.b.enControl).toBe(true);
      expect(staff(sim).comun.muerteSubita).toBeNull();
      expect(staff(sim).comun.banco).toBeGreaterThan(0);
    });

    it('sin ciclos configurados, tras 3 ciclos pide decidir; seguir y cambiar (R-CAC-15, D-52)', async () => {
      await hastaMuerteSubita();
      for (let i = 0; i < 5; i++) await mandar('ResponderCara', { numero: null });
      expect(staff(sim).cambioPreguntaPendiente).toBe(false);
      await mandar('ResponderCara', { numero: null }); // 6 respuestas de muerte súbita = 3 ciclos
      expect(staff(sim).cambioPreguntaPendiente).toBe(true);
      expect(staff(sim).comun.reloj).toBeNull();
      expect(staff(sim).comandosPermitidos).toEqual(expect.arrayContaining(['CambiarPreguntaMuerteSubita', 'SeguirMuerteSubita']));
      expect(staff(sim).comandosPermitidos).not.toContain('ResponderCara');
      const antes = staff(sim).pregunta!.texto;

      await mandar('SeguirMuerteSubita');
      expect(staff(sim).cambioPreguntaPendiente).toBe(false);
      expect(staff(sim).comandosPermitidos).toContain('ResponderCara');
      expect(staff(sim).pregunta!.texto).toBe(antes);

      for (let i = 0; i < 6; i++) await mandar('ResponderCara', { numero: null });
      expect(staff(sim).cambioPreguntaPendiente).toBe(true);
      await mandar('CambiarPreguntaMuerteSubita');
      expect(staff(sim).cambioPreguntaPendiente).toBe(false);
      expect(staff(sim).comun.muerteSubita).toBeNull();
      expect(staff(sim).comandosPermitidos).toContain('MarcarPrimero');
      expect(staff(sim).pregunta!.texto).not.toBe(antes);
    });

    it('con ciclos configurados cambia la pregunta por un reemplazo con botones nuevos (R-CAC-14)', async () => {
      sim.crearPartida({ ...PARTIDA_EJEMPLO, ciclosMuerteSubita: 1 }, 'p2');
      await hastaMuerteSubita();
      expect(staff(sim).comun.muerteSubita).toEqual({ habla: 'A', ciclo: 1, deCiclos: 1 });
      const antes = staff(sim).pregunta!.texto;
      await mandar('ResponderCara', { numero: null });
      await mandar('ResponderCara', { numero: null }); // completan el ciclo 1
      expect(staff(sim).comun.muerteSubita).toBeNull();
      expect(staff(sim).comun.fase).toBe('CaraACara');
      expect(staff(sim).comandosPermitidos).toContain('MarcarPrimero');
      expect(staff(sim).pregunta!.texto).not.toBe(antes);
    });
  });

  it('cada vista trae la época del servidor', () => {
    expect(sim.vista('Tablero').epoca).toBe(sim.epoca);
  });

  it('en el cara a cara la pregunta no llega al tablero hasta que el staff toca el ojo (D-45)', async () => {
    await mandar('EmpezarPartida');
    await mandar('SiguienteRonda');
    expect(tablero(sim).pregunta).toBeNull();
    expect(staff(sim).pregunta?.texto).toContain('posada');
    expect(staff(sim).preguntaEnTablero).toBe(false);
    await mandar('MarcarPrimero', { equipo: 'A' });
    expect(tablero(sim).pregunta).toBeNull();
    await mandar('AlternarPreguntaEnTablero');
    expect(tablero(sim).pregunta?.texto).toContain('posada');
    expect(staff(sim).preguntaEnTablero).toBe(true);
    await mandar('AlternarPreguntaEnTablero');
    expect(tablero(sim).pregunta).toBeNull();
    expect(staff(sim).pregunta?.texto).toContain('posada');
  });

  it('la pregunta vuelve a nacer oculta con cada cara a cara y en las rondas siempre se ve', async () => {
    await mandar('EmpezarPartida');
    await mandar('SiguienteRonda');
    await mandar('MarcarPrimero', { equipo: 'A' });
    await mandar('AlternarPreguntaEnTablero');
    await mandar('ResponderCara', { numero: 1 }); // gana el control: ronda
    expect(staff(sim).comandosPermitidos).not.toContain('AlternarPreguntaEnTablero');
    expect(tablero(sim).pregunta?.texto).toContain('posada');
  });

  it('una partida nueva nace en modo manual salvo que se pida con relojes (D-44)', () => {
    const otro = new SimuladorJuego();
    otro.crearPartida({ equipoA: { nombre: 'A', integrantes: [] }, equipoB: { nombre: 'B', integrantes: [] } }, 'p2');
    expect((otro.vista('Staff').payload as VistaStaff).comun.modoManual).toBe(true);
    otro.cerrar();
    const conRelojes = new SimuladorJuego();
    conRelojes.crearPartida({ equipoA: { nombre: 'A', integrantes: [] }, equipoB: { nombre: 'B', integrantes: [] }, modoManual: false }, 'p3');
    expect((conRelojes.vista('Staff').payload as VistaStaff).comun.modoManual).toBe(false);
    conRelojes.cerrar();
  });

  it('avatar y color de cada equipo: lo elegido llega a las vistas y lo demás se completa sin repetir (D-48)', () => {
    const elegido = new SimuladorJuego();
    elegido.crearPartida(
      { equipoA: { nombre: 'A', integrantes: [], avatar: 'estrella', color: 'coral' }, equipoB: { nombre: 'B', integrantes: [], avatar: 'arbolito', color: 'menta' } },
      'p4',
    );
    const e = (elegido.vista('Staff').payload as VistaStaff).comun;
    expect([e.a.avatar, e.a.color, e.b.avatar, e.b.color]).toEqual(['estrella', 'coral', 'arbolito', 'menta']);
    elegido.cerrar();

    const sinElegir = new SimuladorJuego();
    sinElegir.crearPartida({ equipoA: { nombre: 'A', integrantes: [] }, equipoB: { nombre: 'B', integrantes: [] } }, 'p5');
    const d = (sinElegir.vista('Staff').payload as VistaStaff).comun;
    expect([d.a.avatar, d.a.color, d.b.avatar, d.b.color]).toEqual(['chamaco', 'oro', 'bolita', 'naranja']);
    sinElegir.cerrar();

    // B toma justo lo que A tendría por defecto: A no lo repite.
    const choque = new SimuladorJuego();
    choque.crearPartida({ equipoA: { nombre: 'A', integrantes: [] }, equipoB: { nombre: 'B', integrantes: [], avatar: 'chamaco', color: 'oro' } }, 'p6');
    const c = (choque.vista('Staff').payload as VistaStaff).comun;
    expect(c.a.avatar).not.toBe(c.b.avatar);
    expect(c.a.color).not.toBe(c.b.color);
    choque.cerrar();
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

  it('D-43: ordenAleatorio baraja la copia de la partida; sin el campo o en false respeta el orden del banco', () => {
    const ids = (s: SimuladorJuego) => s.estadoActual!.preguntas.map((q) => q.id);
    const original = ids(sim);
    const otro = new SimuladorJuego();
    otro.crearPartida({ ...PARTIDA_EJEMPLO, ordenAleatorio: false }, 'p2');
    expect(ids(otro)).toEqual(original);

    let distinto = false;
    for (let i = 0; i < 5 && !distinto; i++) {
      otro.crearPartida({ ...PARTIDA_EJEMPLO, ordenAleatorio: true }, `a${i}`);
      distinto = ids(otro).join() !== original.join();
      expect([...ids(otro)].sort()).toEqual([...original].sort());
    }
    expect(distinto).toBe(true);
    otro.cerrar();
  });

  it('D-42: ordenar y revolver cambian el banco que usa la siguiente partida', () => {
    const otro = new SimuladorJuego();
    const ids = otro.banco.listar().preguntas.map((q) => q.id);
    otro.banco.ordenar([...ids].reverse());
    otro.crearPartida({ ...PARTIDA_EJEMPLO, ordenAleatorio: false }, 'p3');
    expect(otro.estadoActual!.preguntas.map((q) => q.id)).toEqual([...ids].reverse());
    otro.cerrar();
  });
});
