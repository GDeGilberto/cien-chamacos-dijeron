import { expect, test } from '../support/fixtures';
import { HubEnPagina, nuevoCommandId } from '../support/hub';
import { conPalabra } from '../support/pantallas';

test.describe('E2E-NAV-16 anti fuga y permisos (R-GEN-03, ADR 0009)', () => {
  test('E2E_NAV_16_el_tablero_sin_cookie_no_puede_mandar_comandos', async ({ juego }) => {
    await juego.prepararPartida();
    await juego.empezar();
    const { staff, tablero } = juego;
    await juego.marcarPrimero('A');
    await staff.responder(1);
    await staff.esperarFase('Control');
    await juego.verificar();
    const id = staff.comun.partidaId;
    const antes = JSON.stringify({ ...staff.comun, ahoraEpochMs: 0 });

    // El contexto del tablero no tiene cookie de sesión.
    expect(await tablero.page.context().cookies()).toEqual([]);
    const hub = await HubEnPagina.abrir(tablero.page);
    // Sin cookie solo puede unirse como Tablero (la partida actual)...
    await hub.unirse(id, 'Tablero');
    // ...y no como Staff ni como Presentador.
    await expect(hub.unirse(id, 'Staff')).rejects.toThrow(/NoPermitido/);
    await expect(hub.unirse(id, 'Presentador')).rejects.toThrow(/NoPermitido/);
    await hub.unirse(id, 'Tablero');

    // Cualquier comando de juego que mande el tablero se rechaza con NoPermitido y versión 0.
    const comandos: [string, Record<string, unknown>][] = [
      ['MarcarX', {}],
      ['Revelar', { numero: 2 }],
      ['Pausar', {}],
      ['TerminarPartida', {}],
      ['Deshacer', {}],
      ['AjustarMarcador', { equipo: 'A', puntos: 100, motivo: 'trampa' }],
    ];
    for (const [tipo, payload] of comandos) {
      const r = await hub.enviar({ tipo, commandId: nuevoCommandId(), turnoId: staff.comun.turnoId, payload });
      expect(r.aceptado, tipo).toBe(false);
      expect(r.rechazo?.codigo, tipo).toBe('NoPermitido');
      expect(r.version, tipo).toBe(0);
    }
    // El servidor además le manda el aviso de rechazo a quien lo intentó.
    const avisos = (await hub.eventos()).filter((e) => e.target === 'Aviso');
    expect(avisos.length).toBeGreaterThanOrEqual(comandos.length);
    await hub.cerrar();

    // La partida no cambió ni un campo.
    await juego.sincronizar();
    expect(JSON.stringify({ ...staff.comun, ahoraEpochMs: 0 })).toBe(antes);
    expect(staff.comun.xs).toBe(0);
    expect(staff.estado.casillas[1].revelada).toBe(false);

    // Sin cookie tampoco se crea una partida, ni se cierra la sesión de otro, ni se piden respaldos (REST).
    const r = await tablero.page.request.post('/api/partidas', {
      data: { equipoA: { nombre: 'X', integrantes: ['x'] }, equipoB: { nombre: 'Y', integrantes: ['y'] } },
    });
    expect(r.status()).toBe(401);
    expect((await tablero.page.request.post('/ops/respaldo')).status()).toBe(401);
    expect((await tablero.page.request.get('/ops/estado')).status()).toBe(401);
  });

  test('E2E_NAV_16_el_presentador_con_su_pin_tampoco_puede_mandar_comandos', async ({ juego }) => {
    await juego.prepararPartida();
    await juego.empezar();
    const { staff, presentador } = juego;
    const hub = await HubEnPagina.abrir(presentador!.page);
    await hub.unirse(staff.comun.partidaId, 'Presentador');
    const r = await hub.enviar({ tipo: 'EmpezarPartida', commandId: nuevoCommandId(), turnoId: staff.comun.turnoId, payload: {} });
    expect(r.rechazo?.codigo).toBe('NoPermitido');
    const r2 = await hub.enviar({ tipo: 'MarcarPrimero', commandId: nuevoCommandId(), turnoId: staff.comun.turnoId, payload: { equipo: 'A' } });
    expect(r2.rechazo?.codigo).toBe('NoPermitido');
    expect(r2.version).toBe(0);
    // El presentador con PIN no puede unirse como Staff (su cookie es de presentador).
    await expect(hub.unirse(staff.comun.partidaId, 'Staff')).rejects.toThrow(/NoPermitido/);
    await hub.cerrar();
    await juego.sincronizar();
    expect(staff.comun.primeroEnCara).toBeNull();
  });

  test('E2E_NAV_16_el_tablero_nunca_recibe_una_respuesta_sin_revelar_ni_por_el_hub_a_mano', async ({ juego }) => {
    await juego.prepararPartida();
    await juego.empezar();
    const { staff, tablero } = juego;
    await juego.marcarPrimero('A');
    await staff.responder(1);
    await staff.esperarFase('Control');
    await juego.revelar(3); // PONCHE; quedan ocultas la #2 y de la #4 a la #6
    const ocultas = juego.pregunta.respuestas.filter((r) => ![1, 3].includes(r.numero));
    expect(ocultas.length).toBe(4);

    // Todo lo que recibió el tablero por el WebSocket de la partida: ni una respuesta oculta.
    const todo = tablero.vigia.tramas.join('\n');
    for (const r of ocultas) expect(conPalabra(todo.toLowerCase(), r.texto), `trama del tablero con "${r.texto}"`).toBe(false);
    expect(tablero.vigia.fugas).toEqual([]);
    for (const v of tablero.vigia.vistas) for (const c of v.payload.casillas.filter((c) => !c.revelada)) expect(c).toMatchObject({ texto: null, puntos: null });

    // Y lo que devuelve `Unirse` como Tablero a un cliente cualquiera tampoco las trae.
    const hub = await HubEnPagina.abrir(tablero.page);
    const vista = JSON.stringify(await hub.unirse(staff.comun.partidaId, 'Tablero')).toLowerCase();
    for (const r of ocultas) expect(conPalabra(vista, r.texto), `Unirse(Tablero) con "${r.texto}"`).toBe(false);
    await hub.cerrar();

    // En cambio el staff (con PIN) sí las ve completas: la diferencia es del servidor, no de la pantalla.
    expect(staff.estado.casillas.every((c) => c.texto !== null)).toBe(true);
  });
});
