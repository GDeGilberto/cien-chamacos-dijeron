import { expect, test } from '../support/fixtures';

/** El plan pide volver en pausa recuperada en menos de 10 s (R-PAU-05). */
const RECUPERACION_MAX_MS = 10_000;

test('E2E_NAV_15_reinicio_del_servidor_con_un_r10_activo_vuelve_en_pausa_recuperada_y_se_puede_reanudar', async ({ juego }) => {
  await juego.prepararPartida();
  await juego.empezar();
  const { staff, tablero, presentador } = juego;

  // Robo en curso: banco 58 (TAMALES, BUÑUELOS y PONCHE) y R10 corriendo.
  await juego.marcarPrimero('A');
  await staff.responder(1);
  await staff.esperarFase('Control');
  await juego.revelar(2, 3);
  await juego.marcarX(2);
  await staff.tocar('MARCAR X');
  await staff.esperarFase('Robo');
  expect(staff.comun.reloj?.venceEpochMs).not.toBeNull();
  const epocaAntes = staff.vigia.ultima!.epoca;
  const partida = staff.comun.partidaId;
  const conexionesAntes = [staff, tablero, presentador!].map((p) => p.vigia.conexionesAbiertas);

  // El servidor se cae y vuelve con la misma base (como un reinicio del contenedor).
  await juego.servidor.reiniciar();
  const arriba = Date.now();

  // Las tres pantallas se reconectan solas (sin recargar) y reciben la vista de pausa recuperada con otra época.
  for (const p of [staff, tablero, presentador!]) {
    await expect
      .poll(() => p.vigia.ultima?.epoca !== epocaAntes && p.vigia.comun?.pausa === 'Recuperada', {
        timeout: RECUPERACION_MAX_MS,
        message: `${p.vigia.rol} vuelve en pausa recuperada`,
      })
      .toBe(true);
  }
  expect(Date.now() - arriba).toBeLessThan(RECUPERACION_MAX_MS);
  [staff, tablero, presentador!].forEach((p, i) => expect(p.vigia.conexionesAbiertas).toBeGreaterThan(conexionesAntes[i]));
  await juego.sincronizar();
  for (const v of [staff.vigia, tablero.vigia, presentador!.vigia]) {
    expect(v.comun?.partidaId).toBe(partida);
    expect(v.comun?.fase).toBe('Robo');
    expect(v.comun?.banco).toBe(58);
    expect(v.comun?.xs).toBe(3);
  }
  // Sin recargar nada: el staff sigue con su sesión (las llaves de la cookie viven en el volumen).
  await expect(staff.page.getByRole('dialog', { name: 'PARTIDA EN PAUSA' })).toBeVisible();
  await expect(tablero.page.getByText('PAUSA', { exact: true })).toBeVisible();
  await expect(staff.page.getByRole('heading', { name: 'ENTRA CON TU PIN' })).toHaveCount(0);
  expect(staff.comun.reloj?.venceEpochMs).toBeNull(); // no se sabe cuánto quedaba: sin fecha límite
  expect(staff.comandos.filter((c) => !['Reanudar', 'TerminarPartida'].includes(c))).toEqual([]);

  // Pasa más tiempo del que le quedaba al R10 y NINGÚN reloj vence solo (R-PAU-05).
  const hasta = Date.now() + 11_000;
  while (Date.now() < hasta) {
    expect(staff.comun.pausa).toBe('Recuperada');
    expect(staff.comun.fase).toBe('Robo');
    expect(staff.comun.reloj?.restanteMs ?? null).not.toBe(0);
    await staff.page.waitForTimeout(250); // vigilancia de un "no pasa nada"
  }
  await expect(staff.page.getByText('Se acabó el tiempo del robo')).toHaveCount(0);

  // Reanudar: el robo sigue con el mínimo de 5 s y se resuelve.
  await staff.reanudar();
  expect(staff.comun.fase).toBe('Robo');
  const queda = staff.comun.reloj!.venceEpochMs! - staff.comun.ahoraEpochMs;
  expect(queda).toBeGreaterThan(3_500);
  expect(queda).toBeLessThanOrEqual(5_500); // el R10 ya había vencido: mínimo 5 s
  await staff.tocarLocal('ACIERTO');
  await staff.responder(4); // POZOLE (10): banco 68
  await staff.esperarFase('FinRonda');
  await juego.verificar();
  expect(staff.comun.banco).toBe(68);
  await expect(staff.page.getByText('Reparto hecho: Las Pozoleras se lleva 68.')).toBeVisible();
  expect(tablero.vigia.fugas).toEqual([]);
});

test('E2E_NAV_15_reinicio_con_la_partida_sin_empezar_no_la_pausa', async ({ juego }) => {
  await juego.prepararPartida({ presentador: false });
  const { staff, tablero } = juego;
  await juego.servidor.reiniciar();
  await expect.poll(() => staff.vigia.conexionesAbiertas, { timeout: 10_000 }).toBeGreaterThan(1);
  await expect(staff.page.getByText('ÁRBITRO · EN LÍNEA')).toBeVisible({ timeout: 10_000 });
  expect(staff.comun.fase).toBe('Preparando');
  await expect(staff.boton('EMPEZAR PARTIDA')).toBeEnabled();
  await expect(tablero.page.getByText('¡BIENVENIDOS!')).toBeVisible();
});
