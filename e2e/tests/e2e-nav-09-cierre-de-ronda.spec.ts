import { expect, test } from '../support/fixtures';
import { HubEnPagina, nuevoCommandId } from '../support/hub';

test('E2E_NAV_09_cierre_de_ronda_corregir_el_reparto_revelar_restantes_y_ajustar_el_marcador', async ({ juego }) => {
  await juego.prepararPartida();
  await juego.empezar();
  const { staff, tablero } = juego;
  const p = juego.pregunta; // P01

  // A gana el control con TAMALES, revela BUÑUELOS (46) y comete 3 errores; B falla el robo.
  await juego.marcarPrimero('A');
  await staff.responder(1);
  await staff.esperarFase('Control');
  await juego.revelar(2);
  await juego.marcarX(2);
  await staff.tocar('MARCAR X');
  await staff.esperarFase('Robo');
  await staff.tocar('FALLO');
  await staff.esperarFase('FinRonda');
  await juego.verificar();
  expect(staff.comun.banco).toBe(46);
  await expect(staff.page.getByText('Propuesta: Los Tamaleros se lleva 46.')).toBeVisible();

  // Mientras no se revelen las restantes, el tablero no trae su texto (ni en el mensaje ni en el DOM).
  const sinRevelar = p.respuestas.filter((r) => r.numero > 2);
  const casillasTablero = () => tablero.vigia.estado.casillas.filter((c) => !c.revelada);
  expect(casillasTablero().every((c) => c.texto === null && c.puntos === null)).toBe(true);
  await tablero.verificarSinFuga(sinRevelar.map((r) => r.texto));

  // Corregir el reparto: se lo dan a Las Pozoleras (el monto no cambia, D-13). Pide confirmación.
  await staff.tocarLocal(/^DAR 46 A POZOLERAS/);
  await expect(staff.page.getByText('¿Dar 46 puntos a Las Pozoleras?')).toBeVisible();
  await staff.tocar('SÍ, DAR PUNTOS');
  await expect.poll(() => staff.comun.b.puntos).toBe(46);
  await juego.verificar();
  expect(staff.comun.a.puntos).toBe(0);
  expect(staff.comun.banco).toBe(0); // el banco pasó al marcador (R-BAN-02)
  await expect(tablero.page.getByText('¡LAS POZOLERAS SE LLEVAN 46!')).toBeVisible();
  expect(casillasTablero().every((c) => c.texto === null)).toBe(true);
  await tablero.verificarSinFuga(sinRevelar.map((r) => r.texto));

  // Revelar las restantes: el tablero las muestra "valen 0" y ni el banco ni el marcador cambian (R-BAN-03).
  await staff.tocar('REVELAR RESTANTES');
  await juego.verificar();
  expect(staff.comun.b.puntos).toBe(46);
  expect(staff.comun.a.puntos).toBe(0);
  expect(staff.comun.banco).toBe(0);
  // Fin de ronda con el tablero completo: 2 reveladas normales y el resto como faltantes ("NO SALIÓ"), sin chips.
  const fin = tablero.page.locator('app-fin-ronda-tablero');
  await expect(fin.locator('app-casilla')).toHaveCount(p.respuestas.length);
  await expect(fin.locator('app-casilla.revelada')).toHaveCount(2);
  await expect(fin.locator('app-casilla.faltante')).toHaveCount(sinRevelar.length);
  await expect(fin.locator('.faltante-etiqueta')).toHaveText(sinRevelar.map(() => 'NO SALIÓ'));
  await expect(fin.locator('.chips')).toHaveCount(0);
  for (const r of sinRevelar) await expect.poll(() => tablero.contiene(r.texto), { message: `el tablero ya muestra ${r.texto}` }).toBe(true);
  // Lo que se revela al cerrar vale 0 puntos en el mensaje del tablero.
  expect(casillasTablero().every((c) => c.texto !== null && c.puntos === 0)).toBe(true);
  expect(tablero.comun.b.puntos).toBe(46);
  expect(staff.comandos).not.toContain('RevelarRestantes');

  // Ajuste de marcador: el motivo es obligatorio (en la pantalla y en el servidor) y el cambio llega a las pantallas.
  await staff.masAcciones();
  await staff.tocarLocal('Ajustar puntos');
  await staff.page.getByRole('radio', { name: /Las Pozoleras/ }).click();
  await staff.page.getByLabel('Puntos (usa negativo para restar)').fill('10');
  await expect(staff.boton('GUARDAR AJUSTE')).toBeDisabled(); // sin motivo
  const hub = await HubEnPagina.abrir(staff.page);
  await hub.unirse(staff.comun.partidaId, 'Staff');
  const sinMotivo = await hub.enviar({
    tipo: 'AjustarMarcador',
    commandId: nuevoCommandId(),
    turnoId: staff.comun.turnoId,
    payload: { equipo: 'B', puntos: 10, motivo: '   ' },
  });
  expect(sinMotivo.aceptado).toBe(false);
  expect(sinMotivo.rechazo?.codigo).toBe('DatosInvalidos');
  await hub.cerrar();
  expect(staff.comun.b.puntos).toBe(46);
  await staff.page.getByLabel('Motivo').fill('Pavo se contó al equipo equivocado');
  await staff.tocar('GUARDAR AJUSTE');
  await expect.poll(() => staff.comun.b.puntos).toBe(56);
  await juego.verificar();
  expect(tablero.comun.b.puntos).toBe(56);
  expect(staff.comun.a.puntos).toBe(0);
  await expect(staff.page.getByRole('dialog', { name: 'MÁS ACCIONES' })).toBeHidden();

  // El ajuste queda guardado: sobrevive a un reinicio del servidor (se reconstruye desde el log).
  await juego.servidor.reiniciar();
  await expect.poll(() => staff.comun.pausa, { timeout: 30_000 }).toBe('Recuperada');
  expect(staff.comun.b.puntos).toBe(56);
  expect(staff.comun.a.puntos).toBe(0);
});
