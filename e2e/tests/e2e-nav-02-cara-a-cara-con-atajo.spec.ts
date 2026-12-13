import { expect, test } from '../support/fixtures';

test('E2E_NAV_02_cara_a_cara_con_atajo_el_staff_marca_a_y_luis_dice_la_numero_1', async ({ juego }) => {
  await juego.prepararPartida();
  await juego.empezar();
  const { staff, tablero, presentador } = juego;
  const p = juego.pregunta; // P01: Tamales 30, Buñuelos 16, Pavo 12...
  expect(p.id).toBe('P01');

  // En el cara a cara el tablero NO sabe la pregunta mientras el staff no toque el ojo (D-45): ni en el DOM ni en el mensaje.
  expect(tablero.comun.fase).toBe('CaraACara');
  expect(tablero.vigia.estado.pregunta).toBeNull();
  await expect(tablero.page.getByText('¡CARA A CARA!')).toBeVisible();
  await expect(tablero.page.getByText('El árbitro lee la pregunta en voz alta…')).toBeVisible();
  expect(await tablero.contiene(p.texto)).toBe(false);
  await juego.verificar();
  // El staff y el presentador sí ven la pregunta.
  expect(staff.estado.pregunta?.texto).toBe(p.texto);
  await expect(presentador!.page.getByText(p.texto)).toBeVisible();

  // El staff marca a Los Tamaleros y arranca el reloj de 5 s. Con el botón presionado la pregunta ya se ve en el tablero (D-50).
  await staff.tocar(/^Los Tamaleros/);
  await juego.sincronizar();
  expect(tablero.comun.primeroEnCara).toBe('A');
  expect(tablero.comun.reloj?.tipo).toBe('CaraACara');
  expect(tablero.vigia.estado.pregunta?.texto).toBe(p.texto);
  expect(await tablero.contiene(p.texto)).toBe(true);
  await expect(staff.page.getByTestId('pregunta-staff')).toContainText(p.texto);
  await expect(tablero.page.getByText(/GANARON EL BOTÓN|RESPONDE LUIS/i)).toBeVisible();
  // El rival del que ganó el botón se ve atenuado (y el ganador destacado); el banner lo dice con texto.
  await expect(tablero.page.locator('.equipo.b')).toHaveClass(/atenuado/);
  await expect(tablero.page.locator('.equipo.a')).toHaveClass(/destacado/);
  await expect(tablero.page.locator('.equipo.a')).not.toHaveClass(/atenuado/);
  await juego.verificar();

  // Luis dice TAMALES (#1): atajo. Banco 30, control de A, B no contesta, sin reloj.
  await staff.responder(1);
  await staff.esperarFase('Control');
  await juego.verificar();
  expect(staff.comun.banco).toBe(30);
  expect(staff.comun.a.enControl).toBe(true);
  expect(staff.comun.b.enControl).toBe(false);
  expect(staff.comun.xs).toBe(0);
  expect(staff.comun.reloj).toBeNull();
  expect(staff.comun.intentos).toEqual([]); // se vacían al ganarse el control (docs/06-contratos.md)
  await expect(tablero.page.locator('.banco-cifra')).toHaveText('30');
  await expect(tablero.page.getByText(/SE QUEDAN CON EL CONTROL/i).or(tablero.page.locator('.banco-cifra'))).toBeVisible();
  await tablero.verificarReveladas(['Tamales']);
  expect(await tablero.contiene('Buñuelos')).toBe(false);
  await expect(presentador!.page.getByText('RESPONDEN LOS TAMALEROS')).toBeVisible();
});
