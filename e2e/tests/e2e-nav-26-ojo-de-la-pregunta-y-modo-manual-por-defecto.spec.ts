import { expect, test } from '../support/fixtures';

/** D-45: el ojo del staff muestra u oculta la pregunta EN EL TABLERO durante el cara a cara y el desempate. */
test('E2E_NAV_26_el_ojo_del_staff_muestra_la_pregunta_en_el_tablero_en_el_cara_a_cara_y_se_ve_siempre_en_el_staff', async ({ juego }) => {
  await juego.prepararPartida();
  await juego.empezar();
  const { staff, tablero } = juego;
  const p = juego.pregunta;
  const ojo = staff.page.getByRole('switch', { name: 'Pregunta en el tablero' });
  const preguntaStaff = staff.page.getByTestId('pregunta-staff');

  // Por defecto, en el cara a cara la pregunta NO está en el tablero; el staff la ve y la lee en voz alta.
  await expect(preguntaStaff).toContainText(p.texto);
  await expect(ojo).toHaveAttribute('aria-pressed', 'false');
  await expect(ojo).toContainText('No se ve en el tablero');
  expect(tablero.vigia.estado.pregunta).toBeNull();
  expect(await tablero.contiene(p.texto)).toBe(false);
  await expect(tablero.page.getByText('El árbitro lee la pregunta en voz alta…')).toBeVisible();
  // La línea inútil de la respuesta #1 ya no existe.
  await expect(staff.page.getByText(/SOLO TÚ/i)).toHaveCount(0);

  // Tocar el ojo la manda al tablero (y el staff sigue viéndola).
  await staff.tocar(ojo);
  await juego.sincronizar();
  await expect(ojo).toHaveAttribute('aria-pressed', 'true');
  await expect(ojo).toContainText('Visible en el tablero');
  await expect(preguntaStaff).toContainText(p.texto);
  expect(tablero.vigia.estado.pregunta?.texto).toBe(p.texto);
  await expect(tablero.page.getByText(p.texto)).toBeVisible();
  await juego.verificar(); // las respuestas sin revelar nunca llegan al tablero

  // Otro toque la oculta del tablero, sin ocultarla en el staff.
  await staff.tocar(ojo);
  await juego.sincronizar();
  await expect(ojo).toHaveAttribute('aria-pressed', 'false');
  expect(tablero.vigia.estado.pregunta).toBeNull();
  expect(await tablero.contiene(p.texto)).toBe(false);
  await expect(preguntaStaff).toContainText(p.texto);

  // Mostrada de nuevo, sigue ahí al marcar quién fue primero.
  await staff.tocar(ojo);
  await juego.marcarPrimero('A');
  await expect(tablero.page.getByText(p.texto)).toBeVisible();

  // Al ganar el control (ronda) la pregunta sigue visible en el tablero y ya no hay ojo.
  await staff.responder(1);
  await staff.esperarFase('Control');
  await juego.verificar();
  await expect(tablero.page.getByText(p.texto)).toBeVisible();
  await expect(preguntaStaff).toContainText(p.texto);
  await expect(ojo).toHaveCount(0);
});

test('E2E_NAV_26_la_pregunta_vuelve_a_nacer_oculta_en_el_tablero_en_la_ronda_siguiente', async ({ juego }) => {
  await juego.prepararPartida();
  await juego.empezar();
  const { staff, tablero } = juego;
  const ojo = staff.page.getByRole('switch', { name: 'Pregunta en el tablero' });

  await staff.tocar(ojo);
  await juego.marcarPrimero('A');
  await staff.responder(1);
  await staff.esperarFase('Control');
  await juego.marcarX(3);
  await staff.tocar('FALLO');
  await staff.esperarFase('FinRonda');
  await staff.tocar('MOSTRAR TODAS');
  await staff.tocar('SIGUIENTE');
  await staff.esperarFase('CaraACara');
  await juego.sincronizar();

  expect(tablero.vigia.estado.pregunta).toBeNull();
  await expect(ojo).toHaveAttribute('aria-pressed', 'false');
});

/** D-44: las partidas nuevas nacen sin relojes. */
test('E2E_NAV_26_una_partida_nueva_nace_en_modo_manual_sin_relojes_y_el_interruptor_los_activa', async ({ juego }) => {
  await juego.prepararPartida({ relojes: false });
  const { staff, tablero } = juego;

  expect(staff.comun.modoManual).toBe(true);
  await expect(staff.page.locator('header.estado').getByText('Manual', { exact: true })).toBeVisible();

  await juego.empezar();
  await juego.marcarPrimero('A');
  expect(staff.comun.reloj).toBeNull(); // sin R5
  expect(staff.comandos).not.toContain('YaRepeti');
  await expect(tablero.page.getByRole('timer')).toHaveCount(0);
  await staff.responder(1);
  await staff.esperarFase('Control');
  expect(staff.comandos).not.toContain('YaRepeti');
  expect(staff.comun.reloj).toBeNull();

  // El interruptor de "Más acciones" activa los relojes: el siguiente turno pide "Ya repetí".
  await staff.activarRelojes();
  await expect(staff.page.locator('header.estado').getByText('Manual', { exact: true })).toHaveCount(0);
  await juego.revelar(2);
  await expect.poll(() => staff.comandos.includes('YaRepeti')).toBe(true);
});

/** La pregunta es la protagonista del staff y aun así queda lugar para responder en un celular chico. */
test('E2E_NAV_26_en_360x640_la_pregunta_es_grande_y_las_respuestas_siguen_al_alcance', async ({ juego }) => {
  await juego.prepararPartida({ presentador: false });
  await juego.empezar();
  const { staff } = juego;
  await staff.page.setViewportSize({ width: 360, height: 640 });
  const tamano = () => staff.page.getByTestId('pregunta-staff').evaluate((e) => parseFloat(getComputedStyle(e).fontSize));

  // ¿Quién fue primero?: la pregunta es lo más grande de la pantalla.
  expect(await tamano()).toBeGreaterThanOrEqual(28);

  // Cara a cara respondiendo: sigue grande y las respuestas empiezan dentro de la pantalla.
  await juego.marcarPrimero('A');
  expect(await tamano()).toBeGreaterThanOrEqual(22);
  const primera = staff.page.getByRole('button', { name: /^1\. / });
  const caja = (await primera.boundingBox())!;
  expect(caja.y + caja.height).toBeLessThanOrEqual(640);
  await expect(staff.page.getByText(/SOLO TÚ/i)).toHaveCount(0);

  // En la ronda (control) también, sin ojo.
  await staff.responder(1);
  await staff.esperarFase('Control');
  expect(await tamano()).toBeGreaterThanOrEqual(26);
  const cajaRonda = (await staff.page.getByRole('button', { name: /^2\. / }).boundingBox())!;
  expect(cajaRonda.y + cajaRonda.height).toBeLessThanOrEqual(640);
});
