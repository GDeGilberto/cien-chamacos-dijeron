import { expect, test } from '../support/fixtures';

test('E2E_NAV_07_robo_acertado_3_x_y_b_dice_pozole', async ({ juego }) => {
  await juego.prepararPartida();
  await juego.empezar();
  const { staff, tablero, presentador } = juego;
  const p = juego.pregunta; // P01: Tamales 30, Buñuelos 16, Pavo 12, Pozole 10, Bacalao 8, Romeritos 4
  const pozole = p.respuestas[3];
  expect(pozole.texto).toBe('Pozole');

  // A tiene el control con TAMALES, BUÑUELOS y PONCHE: banco 58.
  await juego.marcarPrimero('A');
  await staff.responder(1);
  await staff.esperarFase('Control');
  await juego.revelar(2, 3);
  expect(staff.comun.banco).toBe(58);

  // Tercera X: robo para B con reloj de 10 s (R-CTL-07).
  await juego.marcarX(2);
  await staff.tocar('MARCAR X');
  await staff.esperarFase('Robo');
  // El reloj de 10 s corre de verdad: las verificaciones del robo van en paralelo y rápidas.
  expect(staff.comun.xs).toBe(3);
  expect(staff.comun.banco).toBe(58);
  expect(staff.comun.reloj?.tipo).toBe('Robo');
  expect(staff.comun.reloj?.venceEpochMs).not.toBeNull();
  const restante = staff.comun.reloj!.venceEpochMs! - staff.comun.ahoraEpochMs;
  expect(restante).toBeGreaterThan(8_000);
  expect(restante).toBeLessThanOrEqual(10_000);
  // Tras la X el tablero enseña un momento el "tercer error" y luego el ¡ROBO! con el reloj.
  await Promise.all([
    expect(tablero.page.getByText('¡ROBO!', { exact: true })).toBeVisible(),
    expect(tablero.page.getByText('LAS POZOLERAS · UNA SOLA OPORTUNIDAD')).toBeVisible(),
    expect(tablero.page.getByRole('timer')).toBeVisible(),
    expect(presentador!.page.getByText('ROBAN LAS POZOLERAS · UNA SOLA OPORTUNIDAD')).toBeVisible(),
  ]);
  expect(tablero.comun.reloj?.tipo).toBe('Robo');
  // El robo conserva el tablero: las 3 reveladas con su texto y las otras 3 siguen ocultas (sin texto).
  const rejilla = tablero.page.locator('app-robo-tablero app-casilla');
  await expect(rejilla).toHaveCount(p.respuestas.length);
  await expect(tablero.page.locator('app-robo-tablero app-casilla.revelada')).toHaveCount(3);
  for (const r of p.respuestas.slice(0, 3)) await expect(rejilla.filter({ hasText: r.texto })).toHaveCount(1);
  await expect(tablero.page.locator('app-robo-tablero app-casilla .oculta')).toHaveCount(p.respuestas.length - 3);
  expect(await tablero.contiene(pozole.texto)).toBe(false);
  // Sin R5 ni "Ya repetí" ni "Dar más tiempo" en el robo (R-ROB-02).
  expect(staff.comandos).not.toContain('YaRepeti');
  expect(staff.comandos).not.toContain('DarMasTiempo');

  // B dice POZOLE (10): el banco sube a 68 y el servidor lo reparte solo a B (R-ROB-04, R-BAN-02). Sin reloj.
  await staff.tocarLocal('ACIERTO'); // solo resalta la lista; el acierto se registra al tocar la respuesta
  await staff.tocar(new RegExp(`^${pozole.numero}\\. `));
  await staff.esperarFase('FinRonda');
  await juego.verificar();
  expect(tablero.vigia.fugas).toEqual([]);
  expect(staff.comun.banco).toBe(68);
  expect(staff.comun.reloj).toBeNull();
  expect(staff.comun.b.enControl).toBe(false); // el robo no cambia quién tenía el control: el beneficiario va aparte
  expect(staff.vigia.ultima?.payload.beneficiario).toBe('B');
  expect([staff.comun.a.puntos, staff.comun.b.puntos]).toEqual([0, 68]);
  await expect(staff.page.getByText('Reparto hecho: Las Pozoleras se lleva 68.')).toBeVisible();
  await expect(staff.page.getByRole('button', { name: /^CORREGIR: DAR A TAMALEROS/ })).toBeVisible();
  await expect(tablero.page.getByText('¡LAS POZOLERAS SE LLEVAN 68!')).toBeVisible();
});
