import { expect, test } from '../support/fixtures';
import { HubEnPagina, nuevoCommandId } from '../support/hub';

test('E2E_NAV_09_cierre_de_ronda_el_staff_muestra_las_restantes_con_0_corregir_el_reparto_y_ajustar_el_marcador', async ({ juego }) => {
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
  const sinRevelar = p.respuestas.filter((r) => r.numero > 2);
  const casillasTablero = () => tablero.vigia.estado.casillas.filter((c) => !c.revelada);
  // Antes de cerrar, el tablero no trae el texto de las que faltan.
  expect(casillasTablero().every((c) => c.texto === null && c.puntos === null)).toBe(true);
  await staff.tocar('FALLO');
  await staff.esperarFase('FinRonda');
  await juego.verificar();
  expect(staff.comun.banco).toBe(46);

  // El servidor repartió solo (R-BAN-02): A se lleva 46 y no hay nada que confirmar.
  expect([staff.comun.a.puntos, staff.comun.b.puntos]).toEqual([46, 0]);
  expect(staff.vigia.ultima?.payload.beneficiario).toBe('A');
  await expect(staff.page.getByText('Reparto hecho: Los Tamaleros se lleva 46.')).toBeVisible();
  await expect(tablero.page.getByText('¡LOS TAMALEROS SE LLEVAN 46!')).toBeVisible();

  // Las restantes NO llegan solas (R-BAN-03, D-38): el staff las muestra y SIGUIENTE espera a que estén todas.
  const faltan = sinRevelar.map((r) => r.numero);
  expect(staff.estado.restantesPorMostrar).toEqual(faltan);
  expect(staff.comandos).toEqual(expect.arrayContaining(['RevelarRestante', 'RevelarRestantes']));
  expect(staff.comandos).not.toContain('SiguienteRonda');
  await expect(staff.boton('SIGUIENTE')).toBeDisabled();
  expect(casillasTablero().every((c) => c.texto === null && c.puntos === null)).toBe(true);
  await tablero.verificarSinFuga(sinRevelar.map((r) => r.texto));
  const fin = tablero.page.locator('app-fin-ronda-tablero');
  await expect(fin.locator('app-casilla.faltante')).toHaveCount(0);
  await expect(fin.locator('.faltante-etiqueta')).toHaveCount(0);

  // MOSTRAR una por una: solo esa aparece en el tablero, sin etiqueta y con 0 puntos; el resto sigue oculto.
  const primera = sinRevelar[0];
  await staff.tocar(new RegExp(`^MOSTRAR ${primera.numero}\\. `));
  await expect.poll(() => staff.estado.restantesPorMostrar).toEqual(faltan.slice(1));
  await expect.poll(() => tablero.contiene(primera.texto), { message: `el tablero ya muestra ${primera.texto}` }).toBe(true);
  await tablero.verificarSinFuga(sinRevelar.slice(1).map((r) => r.texto));
  await expect(fin.locator('app-casilla.faltante')).toHaveCount(1);
  await expect(fin.locator('.faltante-etiqueta')).toHaveCount(0);
  await expect(fin).not.toContainText('NO SALIÓ');
  expect(casillasTablero().filter((c) => c.texto !== null).map((c) => [c.numero, c.puntos])).toEqual([[primera.numero, 0]]);
  expect(staff.comandos).not.toContain('SiguienteRonda'); // todavía faltan
  await expect(staff.boton('SIGUIENTE')).toBeDisabled();
  expect([staff.comun.a.puntos, staff.comun.b.puntos]).toEqual([46, 0]); // mostrar no cambia marcador ni banco
  expect(staff.comun.banco).toBe(46);

  // MOSTRAR TODAS: llegan las demás y se habilita SIGUIENTE.
  await staff.tocar('MOSTRAR TODAS');
  await expect.poll(() => staff.estado.restantesPorMostrar).toEqual([]);
  for (const r of sinRevelar) await expect.poll(() => tablero.contiene(r.texto), { message: `el tablero ya muestra ${r.texto}` }).toBe(true);
  expect(casillasTablero().every((c) => c.texto !== null && c.puntos === 0)).toBe(true);
  expect(staff.comandos).toContain('SiguienteRonda');
  expect(staff.comandos).not.toContain('RevelarRestantes');
  await expect(staff.boton('SIGUIENTE')).toBeEnabled();
  expect([staff.comun.a.puntos, staff.comun.b.puntos]).toEqual([46, 0]);
  expect(staff.comun.banco).toBe(46);
  await juego.verificar();

  // Corregir el reparto: se lo dan a Las Pozoleras (el monto no cambia, D-13/D-36). Dos toques y sin UI optimista.
  await staff.tocarLocal(/^CORREGIR: DAR A POZOLERAS/);
  await expect(staff.page.getByRole('button', { name: /^TOCA OTRA VEZ: DAR 46 A POZOLERAS/ })).toBeVisible();
  expect(staff.comun.b.puntos).toBe(0); // nada cambia hasta el segundo toque
  await staff.tocar(/^TOCA OTRA VEZ: DAR 46 A POZOLERAS/);
  await expect.poll(() => staff.comun.b.puntos).toBe(46);
  await juego.verificar();
  expect(staff.comun.a.puntos).toBe(0);
  expect(staff.comun.banco).toBe(46); // el banco se conserva para poder corregir otra vez
  expect(staff.vigia.ultima?.payload.beneficiario).toBe('B');
  await expect(tablero.page.getByText('¡LAS POZOLERAS SE LLEVAN 46!')).toBeVisible();
  // Fin de ronda con el tablero completo: 2 reveladas normales y el resto como faltantes (apagadas, sin etiqueta, ya mostradas), sin chips.
  await expect(fin.locator('app-casilla')).toHaveCount(p.respuestas.length);
  await expect(fin.locator('app-casilla.revelada')).toHaveCount(2);
  await expect(fin.locator('app-casilla.faltante')).toHaveCount(sinRevelar.length);
  await expect(fin.locator('.faltante-etiqueta')).toHaveCount(0);
  await expect(fin).not.toContainText('NO SALIÓ');
  await expect(fin.locator('.chips')).toHaveCount(0);
  expect(casillasTablero().every((c) => c.texto !== null && c.puntos === 0)).toBe(true);
  expect(tablero.comun.b.puntos).toBe(46);
  // Se puede corregir de nuevo mientras siga el fin de ronda.
  await juego.corregirReparto('A');
  expect([staff.comun.a.puntos, staff.comun.b.puntos]).toEqual([46, 0]);
  await juego.corregirReparto('B');
  expect([staff.comun.a.puntos, staff.comun.b.puntos]).toEqual([0, 46]);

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
  // Lo que el staff ya mostró también se recupera desde el log: sigue en el tablero y no queda nada por mostrar.
  expect(staff.estado.restantesPorMostrar).toEqual([]);
  await expect.poll(() => tablero.vigia.estado.casillas.filter((c) => !c.revelada).every((c) => c.texto !== null && c.puntos === 0)).toBe(true);
});
