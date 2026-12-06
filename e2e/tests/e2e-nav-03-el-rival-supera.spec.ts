import { expect, test } from '../support/fixtures';

test('E2E_NAV_03_el_rival_supera_luis_dice_ponche_12_y_carmen_dice_buñuelos_16', async ({ juego }) => {
  await juego.prepararPartida();
  await juego.empezar();
  const { staff, tablero, presentador } = juego;
  const p = juego.pregunta; // P01: Tamales 30, Buñuelos 16, Ponche 12, Pozole 10...
  const ponche = p.respuestas[2];
  const buñuelos = p.respuestas[1];
  expect([ponche.texto, buñuelos.texto]).toEqual(['Ponche', 'Buñuelos']);

  await juego.marcarPrimero('A');
  // Luis (A) dice PONCHE (12): banco 12 y ahora contesta el rival, Carmen.
  await staff.responder(ponche.numero);
  await expect.poll(() => staff.comun.banco).toBe(ponche.puntos);
  await juego.verificar();
  expect(staff.comun.fase).toBe('CaraACara');
  expect(staff.comandos).toContain('ResponderCara');
  expect(staff.comandos).toContain('RepetidaCara'); // "contesta el rival": una respuesta ya revelada cuenta como repetida
  await expect(staff.page.getByText('AHORA CONTESTA')).toBeVisible();
  await tablero.verificarReveladas(['Ponche']);
  expect(await tablero.contiene('Buñuelos')).toBe(false);
  expect(tablero.comun.reloj?.tipo).toBe('CaraACara');

  // Carmen (B) dice BUÑUELOS (16): banco 28 y B se queda con el control porque su respuesta vale más.
  await staff.responder(buñuelos.numero);
  await staff.esperarFase('Control');
  await juego.verificar();
  expect(staff.comun.banco).toBe(ponche.puntos + buñuelos.puntos);
  expect(staff.comun.b.enControl).toBe(true);
  expect(staff.comun.a.enControl).toBe(false);
  expect(staff.comun.xs).toBe(0);
  await expect(tablero.page.locator('.banco-cifra')).toHaveText('28');

  // Las tres pantallas coinciden.
  for (const v of [staff.vigia, tablero.vigia, presentador!.vigia]) {
    expect(v.comun?.banco).toBe(28);
    expect(v.comun?.b.enControl).toBe(true);
  }
  await expect(presentador!.page.getByText('RESPONDEN LAS POZOLERAS')).toBeVisible();
  await tablero.verificarReveladas(['Ponche', 'Buñuelos']);
});

test('E2E_NAV_03_variante_si_carmen_no_esta_el_control_es_de_luis_y_no_hay_x', async ({ juego }) => {
  await juego.prepararPartida({ presentador: false });
  await juego.empezar();
  const { staff } = juego;
  await juego.marcarPrimero('A');
  await staff.responder(juego.pregunta.respuestas[1].numero); // Buñuelos 16
  await expect.poll(() => staff.comun.banco).toBe(16);
  await staff.tocar('NO ESTÁ'); // Carmen no acierta
  await staff.esperarFase('Control');
  await juego.verificar();
  expect(staff.comun.banco).toBe(16);
  expect(staff.comun.a.enControl).toBe(true);
  expect(staff.comun.xs).toBe(0);
});
