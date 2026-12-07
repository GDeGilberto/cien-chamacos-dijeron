import { expect, test } from '../support/fixtures';

test('E2E_NAV_06_todas_reveladas_a_revela_las_6_con_2_x_el_servidor_reparte_solo_y_sin_robo', async ({ juego }) => {
  await juego.prepararPartida();
  await juego.empezar();
  const { staff, tablero } = juego;
  const p = juego.pregunta; // P01: 30 + 16 + 12 + 10 + 8 + 4
  const total = p.respuestas.reduce((s, r) => s + r.puntos, 0);
  expect(total).toBe(80);

  await juego.marcarPrimero('A');
  await staff.responder(1); // atajo: control de A con TAMALES (30)
  await staff.esperarFase('Control');
  await juego.verificar();

  await juego.revelar(2);
  await juego.marcarX(1);
  await juego.revelar(3);
  await juego.marcarX(1);
  expect(staff.comun.xs).toBe(2);
  expect(staff.comun.fase).toBe('Control');
  await juego.revelar(4, 5);
  expect(staff.comun.banco).toBe(30 + 16 + 12 + 10 + 8);
  expect(staff.comun.fase).toBe('Control'); // todavía falta una

  // La última respuesta cierra la ronda: banco completo y el servidor lo reparte solo a A; no hay robo (R-CTL-08, R-BAN-02).
  await staff.responder(6);
  await staff.esperarFase('FinRonda');
  await juego.verificar();
  expect(staff.comun.banco).toBe(80);
  expect(staff.comun.fase).not.toBe('Robo');
  expect(tablero.vigia.vistas.some((v) => v.payload.comun.fase === 'Robo')).toBe(false);

  // No faltó ninguna respuesta (D-38): no hay nada que mostrar y SIGUIENTE ya está habilitado.
  expect(staff.estado.restantesPorMostrar).toEqual([]);
  expect(staff.comandos).not.toContain('RevelarRestante');
  expect(staff.comandos).not.toContain('RevelarRestantes');
  expect(staff.comandos).toContain('SiguienteRonda');
  await expect(staff.boton('SIGUIENTE')).toBeEnabled();

  // Sin confirmar nada: el marcador ya es 80 - 0 en las pantallas y el staff solo ve "REPARTO HECHO" (R-BAN-02).
  expect(staff.comun.a.puntos).toBe(80);
  expect(staff.comun.b.puntos).toBe(0);
  expect(staff.vigia.ultima?.payload.beneficiario).toBe('A');
  await expect(staff.page.getByText('REPARTO HECHO', { exact: true })).toBeVisible();
  await expect(staff.page.getByRole('alertdialog')).toHaveCount(0);
  await expect(staff.page.getByText('Reparto hecho: Los Tamaleros se lleva 80.')).toBeVisible();
  await expect(tablero.page.getByText('¡LOS TAMALEROS SE LLEVAN 80!')).toBeVisible();
  expect(tablero.comun.a.puntos).toBe(80);
  expect(tablero.comun.b.puntos).toBe(0);
  await expect(tablero.page.locator('app-fin-ronda-tablero app-marcador.equipo-A .puntos')).toHaveText('80');
  await expect(tablero.page.locator('app-fin-ronda-tablero app-marcador.equipo-B .puntos')).toHaveText('0');
});
