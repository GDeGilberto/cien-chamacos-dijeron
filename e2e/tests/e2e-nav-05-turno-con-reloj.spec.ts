import { expect, test } from '../support/fixtures';

/** Relojes reales del servidor (5 s por turno): una sola prueba larga, sin esperas fijas. */
test('E2E_NAV_05_turno_con_reloj_aviso_sin_x_dar_mas_tiempo_una_vez_y_repetida_sin_x', async ({ juego }) => {
  await juego.prepararPartida();
  await juego.empezar();
  const { staff, tablero, presentador } = juego;
  const p = juego.pregunta;

  // Control de A con TAMALES (atajo).
  await juego.marcarPrimero('A');
  await staff.responder(1);
  await staff.esperarFase('Control');
  await juego.verificar();
  expect(staff.comun.a.jugadorEnTurno).toBe('Luis');
  expect(staff.comandos).toContain('YaRepeti');
  expect(staff.comun.reloj).toBeNull(); // R-CTL-03: sin "Ya repetí" no hay reloj

  // "Ya repetí": arranca el reloj de 5 s en las tres pantallas.
  await staff.tocar('YA REPITIÓ LA PREGUNTA · INICIAR 5 s');
  await juego.verificar();
  expect(staff.comun.reloj?.tipo).toBe('Turno');
  expect(staff.comun.reloj?.venceEpochMs).not.toBeNull();
  await expect(tablero.page.getByRole('timer')).toBeVisible();
  await expect(staff.page.getByRole('timer').first()).toBeVisible();
  await expect(presentador!.page.getByRole('timer')).toBeVisible();
  await expect(tablero.page.getByText('RESPONDE LUIS')).toBeVisible();

  // Vence el R5: aviso al staff, y NO se marca la X sola (R-CTL-04).
  const venceAviso = () => staff.comun.reloj?.venceEpochMs === null && staff.comun.reloj?.restanteMs === 0;
  await expect.poll(venceAviso, { timeout: 15_000, message: 'el R5 vence y llega el aviso de tiempo' }).toBe(true);
  await juego.verificar();
  expect(staff.comun.xs).toBe(0);
  expect(staff.comun.fase).toBe('Control');
  const modal = staff.page.getByRole('alertdialog');
  await expect(modal).toContainText('¿APLICAR LA X A LOS TAMALEROS?');
  await expect(modal.getByRole('button', { name: 'SÍ, MARCAR X' })).toBeVisible();
  await expect(modal.getByRole('button', { name: 'DAR MÁS TIEMPO (+5 s)' })).toBeVisible();
  // El tablero muestra el reloj en cero y la X no apareció.
  await expect(tablero.page.getByRole('timer')).toHaveAttribute('aria-label', '0 segundos');
  expect(tablero.comun.xs).toBe(0);

  // "Dar más tiempo": nuevo R5 con más tiempo usado (una sola vez por turno, R-CTL-05).
  await staff.tocar(modal.getByRole('button', { name: 'DAR MÁS TIEMPO (+5 s)' }));
  await juego.verificar();
  expect(staff.comun.reloj?.masTiempoUsado).toBe(true);
  expect(staff.comun.reloj?.venceEpochMs).not.toBeNull();
  expect(staff.comun.xs).toBe(0);
  await expect(staff.page.getByRole('alertdialog')).toBeHidden();

  // Dice una respuesta ya revelada (TAMALES): repetida. No suma X, no cambia el banco y el reloj reinicia (R-CTL-06).
  const venceAntes = staff.comun.reloj!.venceEpochMs!;
  const bancoAntes = staff.comun.banco;
  await staff.responder(1); // la #1 está revelada: tocarla = repetida
  await expect.poll(() => (staff.comun.reloj?.venceEpochMs ?? 0) > venceAntes, { message: 'el reloj se reinicia con la repetida' }).toBe(true);
  await juego.verificar();
  expect(staff.comun.xs).toBe(0);
  expect(staff.comun.banco).toBe(bancoAntes);
  expect(staff.comun.a.jugadorEnTurno).toBe('Luis'); // sigue el mismo turno
  expect(await tablero.contiene(p.respuestas[1].texto)).toBe(false);

  // Vuelve a vencer: "Dar más tiempo" ya se usó en este turno, solo queda marcar la X.
  await expect.poll(venceAviso, { timeout: 15_000 }).toBe(true);
  await expect(staff.page.getByRole('alertdialog')).toContainText('¿APLICAR LA X A LOS TAMALEROS?');
  await expect(staff.page.getByRole('button', { name: 'DAR MÁS TIEMPO (+5 s)' })).toHaveCount(0);
  expect(staff.comandos).not.toContain('DarMasTiempo');
  await staff.tocar('SÍ, MARCAR X');
  await expect.poll(() => staff.comun.xs).toBe(1);
  await juego.verificar();
  // Turno de Ana, esperando "Ya repetí", y "Dar más tiempo" disponible otra vez en el turno nuevo.
  expect(staff.comun.a.jugadorEnTurno).toBe('Ana');
  expect(staff.comun.reloj).toBeNull();
  expect(staff.comandos).toContain('YaRepeti');
  await staff.tocar('YA REPITIÓ LA PREGUNTA · INICIAR 5 s');
  await expect.poll(venceAviso, { timeout: 15_000 }).toBe(true);
  await expect(staff.page.getByRole('alertdialog').getByRole('button', { name: 'DAR MÁS TIEMPO (+5 s)' })).toBeVisible();
});
