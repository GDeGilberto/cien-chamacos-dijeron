import { expect, test } from '../support/fixtures';

test('E2E_NAV_20_modo_manual_una_ronda_con_robo_sin_ningun_reloj_ni_aviso', async ({ juego }) => {
  await juego.prepararPartida();
  await juego.empezar();
  const { staff, tablero } = juego;

  await staff.masAcciones();
  await staff.page.getByRole('switch', { name: 'Modo manual (sin relojes)' }).click();
  await expect.poll(() => staff.vigia.comun?.modoManual).toBe(true);
  await staff.page.keyboard.press('Escape');
  await juego.sincronizar();

  await expect(staff.page.getByRole('status').filter({ hasText: 'Modo manual activo' })).toBeVisible();
  await expect(staff.page.locator('header.estado').getByText('Manual', { exact: true })).toBeVisible();
  await expect(tablero.page.getByRole('timer')).toHaveCount(0);

  await juego.marcarPrimero('A');
  expect(staff.comun.reloj).toBeNull(); // sin R5 en el cara a cara
  await staff.responder(1);
  await staff.esperarFase('Control');
  expect(staff.comun.reloj).toBeNull();
  // En modo manual no existe el paso "Ya repetí" (R-GEN-04, D-37): ni el comando ni el botón, y se puede marcar de inmediato.
  expect(staff.comandos).not.toContain('YaRepeti');
  await expect(staff.boton('YA REPITIÓ LA PREGUNTA · INICIAR 5 s')).toHaveCount(0);
  await juego.revelar(2);
  expect(staff.comandos).not.toContain('YaRepeti'); // el turno siguiente tampoco espera
  await staff.responder(1); // Repetida: dijo una ya revelada; no suma X
  expect(staff.comun.xs).toBe(0);
  await juego.marcarX(2);
  expect(staff.comandos).not.toContain('YaRepeti');
  await staff.tocar('MARCAR X');
  await staff.esperarFase('Robo');
  expect(staff.comun.reloj).toBeNull(); // sin R10

  // Pasa más del tiempo de un R10 y no vence nada solo.
  const hasta = Date.now() + 11_000;
  while (Date.now() < hasta) {
    expect(staff.comun.fase).toBe('Robo');
    expect(staff.comun.reloj).toBeNull();
    await staff.page.waitForTimeout(250); // vigilancia de un "no pasa nada"
  }
  expect(tablero.vigia.avisos).toEqual([]);
  await juego.verificar();

  // El robo se resuelve a mano igual que siempre: la ronda termina y reparte al ganador.
  await staff.tocarLocal('ACIERTO');
  await staff.responder(3);
  await staff.esperarFase('FinRonda');
  await juego.verificar();
  expect(staff.comun.reloj).toBeNull();
  expect(staff.vigia.ultima?.payload.beneficiario).toBe('B'); // robo acertado: el servidor reparte solo al que robó
  expect(staff.comun.b.puntos).toBeGreaterThan(0);
  expect(tablero.vigia.fugas).toEqual([]);
});
