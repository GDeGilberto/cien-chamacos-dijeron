import { expect, test } from '../support/fixtures';
import { HubEnPagina, nuevoCommandId } from '../support/hub';

/** Reloj real de 10 s del robo: se espera a que venza de verdad. */
test('E2E_NAV_08_robo_fallado_vence_el_r10_el_staff_marca_fallo_y_no_se_puede_deshacer', async ({ juego }) => {
  await juego.prepararPartida();
  await juego.empezar();
  const { staff, tablero } = juego;

  await juego.marcarPrimero('A');
  await staff.responder(1); // TAMALES: banco 30
  await staff.esperarFase('Control');
  await juego.marcarX(2);
  await staff.tocar('MARCAR X');
  await staff.esperarFase('Robo');
  expect(staff.comun.banco).toBe(30);
  // El robo muestra el tablero: TAMALES revelada con su texto y el resto oculto.
  const casillasRobo = tablero.page.locator('app-robo-tablero app-casilla');
  await expect(casillasRobo.filter({ hasText: 'Tamales' })).toHaveCount(1);
  await expect(tablero.page.locator('app-robo-tablero app-casilla.revelada')).toHaveCount(1);
  await expect(tablero.page.locator('app-robo-tablero app-casilla .oculta')).toHaveCount((await casillasRobo.count()) - 1);

  // Vence el R10: aviso "Acertó o Falló". Nada se decide solo (R-ROB-02).
  await expect
    .poll(() => staff.comun.reloj?.venceEpochMs === null && staff.comun.reloj?.restanteMs === 0, {
      timeout: 20_000,
      message: 'vence el R10 y llega el aviso del robo',
    })
    .toBe(true);
  await juego.verificar();
  expect(staff.comun.fase).toBe('Robo');
  expect(staff.comun.banco).toBe(30);
  expect(staff.comun.xs).toBe(3);
  expect(staff.comun.a.puntos + staff.comun.b.puntos).toBe(0);
  await expect(staff.page.getByRole('alertdialog')).toContainText('Se acabó el tiempo del robo');
  await expect(tablero.page.getByRole('timer')).toHaveAttribute('aria-label', '0 segundos');
  // En el robo no hay "Dar más tiempo" ni "Ya repetí".
  expect(staff.comandos).not.toContain('DarMasTiempo');
  expect(staff.comandos).not.toContain('YaRepeti');

  // Después de un reloj vencido ya no se puede deshacer (R-DSH-02): el botón no existe y el servidor lo rechaza.
  expect(staff.comandos).not.toContain('Deshacer');
  await expect(staff.page.getByRole('button', { name: 'DESHACER' })).toHaveCount(0);
  const hub = await HubEnPagina.abrir(staff.page);
  await hub.unirse(staff.comun.partidaId, 'Staff');
  const r = await hub.enviar({ tipo: 'Deshacer', commandId: nuevoCommandId(), turnoId: staff.comun.turnoId, payload: {} });
  expect(r.aceptado).toBe(false);
  expect(r.rechazo?.codigo).toBe('EstadoInvalido');
  await hub.cerrar();

  // El staff marca "Falló" (la respuesta del robo no estaba): el servidor reparte el banco 30 a A (R-ROB-05, R-BAN-02).
  await staff.tocar(staff.page.getByRole('alertdialog').getByRole('button', { name: 'SÍ, NO ESTÁ' }));
  await staff.esperarFase('FinRonda');
  // El tablero muestra la X grande del robo fallado de Las Pozoleras aunque la fase ya sea FinRonda (D-39).
  expect(tablero.vigia.estado.fallo).toMatchObject({ tipo: 'Robo', equipo: 'B' });
  await expect(tablero.page.locator('app-fallo-tablero[data-tipo="Robo"]')).toBeVisible();
  await expect(tablero.page.locator('app-fallo-tablero')).toContainText('¡ROBO FALLADO!');
  await expect(tablero.page.locator('app-fallo-tablero')).toContainText(/las pozoleras/i);
  await juego.verificar();
  expect(staff.comun.banco).toBe(30);
  expect(staff.comun.reloj).toBeNull();
  expect(staff.vigia.ultima?.payload.beneficiario).toBe('A');
  expect([staff.comun.a.puntos, staff.comun.b.puntos]).toEqual([30, 0]);
  await expect(staff.page.getByText('Reparto hecho: Los Tamaleros se lleva 30.')).toBeVisible();
  await expect(staff.page.getByRole('button', { name: /^CORREGIR: DAR A POZOLERAS/ })).toBeVisible();
  await expect(tablero.page.getByText('¡LOS TAMALEROS SE LLEVAN 30!')).toBeVisible();
});

test('E2E_NAV_08_variante_fallo_con_el_boton_fallo_antes_de_que_venza_el_reloj', async ({ juego }) => {
  await juego.prepararPartida({ presentador: false });
  await juego.empezar();
  const { staff } = juego;
  await juego.marcarPrimero('B');
  await staff.responder(1);
  await staff.esperarFase('Control');
  await juego.marcarX(2);
  await staff.tocar('MARCAR X');
  await staff.esperarFase('Robo');
  await staff.tocar('FALLO');
  await staff.esperarFase('FinRonda');
  await juego.verificar();
  expect(staff.comun.banco).toBe(30);
  await expect(staff.page.getByText('Reparto hecho: Las Pozoleras se lleva 30.')).toBeVisible();
});
