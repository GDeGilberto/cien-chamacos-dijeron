import { expect, test } from '../support/fixtures';
import { HubEnPagina, nuevoCommandId } from '../support/hub';

test('E2E_NAV_17_doble_toque_mismo_command_id_cuenta_una_vez_y_un_turno_id_viejo_se_rechaza', async ({ juego }) => {
  await juego.prepararPartida({ presentador: false });
  await juego.empezar();
  const { staff } = juego;
  await juego.marcarPrimero('A');
  await staff.responder(1);
  await staff.esperarFase('Control');
  await juego.verificar();
  expect(staff.comun.xs).toBe(0);

  const hub = await HubEnPagina.abrir(staff.page);
  await hub.unirse(staff.comun.partidaId, 'Staff');
  const turnoViejo = staff.comun.turnoId;
  const commandId = nuevoCommandId();

  // El mismo MarcarX dos veces con el mismo commandId: los dos devuelven el mismo resultado y solo hay una X.
  const primero = await hub.enviar({ tipo: 'MarcarX', commandId, turnoId: turnoViejo, payload: {} });
  const repetido = await hub.enviar({ tipo: 'MarcarX', commandId, turnoId: turnoViejo, payload: {} });
  expect(primero.aceptado).toBe(true);
  expect(repetido).toEqual(primero);
  await expect.poll(() => staff.comun.xs).toBe(1);
  await juego.verificar();
  expect(staff.comun.xs).toBe(1);
  expect(staff.comun.turnoId).toBeGreaterThan(turnoViejo);

  // Un comando nuevo con el turnoId de antes se rechaza como TurnoObsoleto y no cambia nada.
  const viejo = await hub.enviar({ tipo: 'MarcarX', commandId: nuevoCommandId(), turnoId: turnoViejo, payload: {} });
  expect(viejo.aceptado).toBe(false);
  expect(viejo.rechazo?.codigo).toBe('TurnoObsoleto');
  await juego.sincronizar();
  expect(staff.comun.xs).toBe(1);

  // Un comando de juego sin turnoId es DatosInvalidos (D-35).
  const sin = await hub.enviar({ tipo: 'MarcarX', commandId: nuevoCommandId(), turnoId: null, payload: {} });
  expect(sin.rechazo?.codigo).toBe('DatosInvalidos');
  expect(staff.comun.xs).toBe(1);

  // Con el turnoId vigente sí se acepta.
  const vigente = await hub.enviar({ tipo: 'MarcarX', commandId: nuevoCommandId(), turnoId: staff.comun.turnoId, payload: {} });
  expect(vigente.aceptado).toBe(true);
  await expect.poll(() => staff.comun.xs).toBe(2);
  await hub.cerrar();
});
