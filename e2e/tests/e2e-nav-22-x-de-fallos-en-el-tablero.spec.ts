import { expect, test } from '../support/fixtures';

/**
 * D-39: el tablero anima una X grande cuando falla una respuesta que no pasa por el contador de turno: "No está" en el
 * cara a cara y el robo fallado. La señal es `fallo` en la vista del tablero, con un id que solo crece.
 */
test('E2E_NAV_22_no_esta_en_el_cara_a_cara_muestra_la_x_del_equipo_que_fallo', async ({ juego }) => {
  await juego.prepararPartida();
  await juego.empezar();
  const { staff, tablero } = juego;
  const velo = tablero.page.locator('app-fallo-tablero');
  expect(tablero.vigia.estado.fallo ?? null).toBeNull();
  await expect(velo).toHaveCount(0);

  // A gana el botón y dice "No está": X de Los Tamaleros.
  await juego.marcarPrimero('A');
  await staff.tocar('NO ESTÁ');
  await expect(velo).toBeVisible();
  await expect(velo).toHaveAttribute('data-tipo', 'CaraACara');
  await expect(velo).toContainText('¡NO ESTÁ!');
  await expect(velo).toContainText(/los tamaleros/i);
  const primero = tablero.vigia.estado.fallo!;
  expect(primero).toMatchObject({ tipo: 'CaraACara', equipo: 'A' });
  // La X dura un momento y se quita sola; la pantalla vuelve al cara a cara.
  await expect(velo).toHaveCount(0, { timeout: 6_000 });
  await expect(tablero.page.getByText('CARA A CARA', { exact: false }).first()).toBeVisible();

  // El rival también falla: otra X, con id nuevo, del otro equipo. Los dos fallaron: muerte súbita (R-CAC-13).
  await staff.tocar('NO ESTÁ');
  await expect(velo).toBeVisible();
  await expect(velo).toContainText(/las pozoleras/i);
  const segundo = tablero.vigia.estado.fallo!;
  expect(segundo.id).toBeGreaterThan(primero.id);
  expect(segundo).toMatchObject({ tipo: 'CaraACara', equipo: 'B' });
  await expect.poll(() => staff.comun.muerteSubita?.habla).toBe('A');

  // Un acierto no deja X: el fallo de la vista sigue siendo el anterior.
  await expect(velo).toHaveCount(0, { timeout: 6_000 });
  await staff.responder(3); // habla A en la muerte súbita y acierta
  await staff.esperarFase('Control');
  await juego.verificar();
  await expect(velo).toHaveCount(0);
  expect(tablero.vigia.estado.fallo?.id).toBe(segundo.id);
  expect(tablero.vigia.fugas).toEqual([]);
});

test('E2E_NAV_22_robo_fallado_muestra_la_x_aunque_la_fase_ya_sea_fin_de_ronda_y_no_se_repite_al_recargar', async ({ juego }) => {
  await juego.prepararPartida({ presentador: false });
  await juego.empezar();
  const { staff, tablero } = juego;
  const velo = tablero.page.locator('app-fallo-tablero');

  await juego.marcarPrimero('A');
  await staff.responder(1);
  await staff.esperarFase('Control');
  await juego.marcarX(2);
  await staff.tocar('MARCAR X');
  await staff.esperarFase('Robo');
  await staff.tocar('FALLO'); // B no acertó: la fase pasa directo a FinRonda
  await staff.esperarFase('FinRonda');

  await expect(velo).toBeVisible();
  await expect(velo).toHaveAttribute('data-tipo', 'Robo');
  await expect(velo).toContainText('¡ROBO FALLADO!');
  await expect(velo).toContainText(/las pozoleras/i);
  expect(tablero.vigia.estado.fallo).toMatchObject({ tipo: 'Robo', equipo: 'B' });
  expect(tablero.comun.fase).toBe('FinRonda');
  await expect(velo).toHaveCount(0, { timeout: 6_000 });
  await expect(tablero.page.locator('app-fin-ronda-tablero')).toBeVisible();

  // Reconectar (recargar el proyector) trae el mismo fallo en la primera vista, pero no vuelve a animarlo.
  const id = tablero.vigia.estado.fallo!.id;
  await tablero.page.reload();
  await expect(tablero.page.locator('app-fin-ronda-tablero')).toBeVisible();
  await expect.poll(() => tablero.vigia.estado.fallo?.id).toBe(id);
  await tablero.page.waitForTimeout(1_000);
  await expect(velo).toHaveCount(0);

  // Y un robo acertado en la ronda siguiente no deja X de fallo nueva.
  await juego.siguienteRonda();
  await staff.esperarFase('CaraACara');
  await expect.poll(() => tablero.vigia.estado.fallo ?? null).toBeNull(); // ronda nueva: se limpia
});
