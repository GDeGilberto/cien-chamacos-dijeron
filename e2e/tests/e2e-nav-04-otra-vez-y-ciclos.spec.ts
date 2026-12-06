import { expect, test } from '../support/fixtures';

test.describe('E2E-NAV-04 "Otra vez" y ciclos (R-CAC-02, R-CAC-08, R-CAC-09, R-CAC-11)', () => {
  test('E2E_NAV_04_otra_vez_y_ciclo_2_con_ana_vs_diana', async ({ juego }) => {
    await juego.prepararPartida();
    await juego.empezar();
    const { staff, tablero, presentador } = juego;
    const p = juego.pregunta;

    // "Otra vez · no se vio quién": misma pregunta, mismo ciclo, misma pareja, sin banco ni reloj (R-CAC-02).
    expect(staff.comun.ciclo).toBe(1);
    expect(staff.comun.a.jugadorEnTurno).toBe('Luis');
    expect(staff.comun.b.jugadorEnTurno).toBe('Carmen');
    await staff.tocar('OTRA VEZ · NO SE VIO QUIÉN');
    await juego.verificar();
    expect(staff.comun.fase).toBe('CaraACara');
    expect(staff.comun.ciclo).toBe(1);
    expect(staff.comun.banco).toBe(0);
    expect(staff.comun.reloj).toBeNull();
    expect(staff.comun.a.jugadorEnTurno).toBe('Luis');
    expect(juego.pregunta.id).toBe(p.id);
    // El tablero lo anuncia como "¡Otra vez!".
    await expect.poll(() => tablero.vigia.estado.aviso ?? '').toMatch(/otra vez/i);
    expect(await tablero.contiene(p.texto)).toBe(false); // la pregunta sigue oculta

    // Reiniciar botones (mantén pulsado) tras marcar a A por error (R-CAC-11): vuelve a esperar el botón.
    await juego.marcarPrimero('A');
    expect(staff.comun.reloj?.tipo).toBe('CaraACara');
    await staff.mantener('MANTÉN PULSADO: REINICIAR');
    await juego.verificar();
    expect(staff.comun.primeroEnCara).toBeNull();
    expect(staff.comun.reloj).toBeNull();
    expect(staff.comun.ciclo).toBe(1);

    // Fallan los dos: A "No está" y B "No está" -> ciclo 2 con Ana vs Diana, misma pregunta (R-CAC-08).
    await juego.marcarPrimero('A');
    await staff.tocar('NO ESTÁ');
    await juego.verificar();
    expect(staff.comun.fase).toBe('CaraACara');
    expect(staff.comun.xs).toBe(0);
    await staff.tocar('NO ESTÁ');
    await expect.poll(() => staff.comun.ciclo).toBe(2);
    await juego.verificar();
    expect(staff.comun.fase).toBe('CaraACara');
    expect(staff.comun.banco).toBe(0);
    expect(staff.comun.xs).toBe(0);
    expect(staff.comun.a.jugadorEnTurno).toBe('Ana');
    expect(staff.comun.b.jugadorEnTurno).toBe('Diana');
    expect(juego.pregunta.id).toBe(p.id);
    expect(staff.comun.primeroEnCara).toBeNull();

    // Las tres pantallas lo dicen: el presentador ve "ciclo 2 de 3" y el tablero "capitán: Ana".
    await expect(presentador!.page.getByText('CICLO 2 DE 3', { exact: true })).toBeVisible();
    await expect(tablero.page.getByText('CICLO 2 DE 3', { exact: true })).toBeVisible();
    await expect(tablero.page.getByText('Capitán: Ana')).toBeVisible();
    await expect(tablero.page.getByText('Capitán: Diana')).toBeVisible();
  });

  
  test('E2E_NAV_04_tope_de_3_ciclos_entra_el_reemplazo_y_en_el_segundo_tope_el_staff_elige_el_control', async ({ juego }) => {
    const { staff, tablero } = await llegarAlSegundoTope(juego);
    const primera = juego.preguntas[0];
    expect(await tablero.contiene(primera.texto)).toBe(false);
    await expect(staff.page.getByRole('heading', { name: '¿QUIÉN SE LLEVA EL CONTROL?' })).toBeVisible();
    await juego.verificar();
    expect(staff.comandos).toContain('AsignarControl');
    await staff.tocar(juego.boton('B'));
    await staff.esperarFase('Control');
    await juego.verificar();
    expect(staff.comun.b.enControl).toBe(true);
    expect(staff.comun.banco).toBe(0);
    expect(juego.pregunta.id).toBe('P05');
  });

  // HALLAZGO H-02: el servidor no manda ningún aviso al tablero en EligeControl y el tablero sigue mostrando
  // el cara a cara normal (pregunta visible, "ganen el botón"); el texto "EL STAFF ELIGE…" solo existe en el simulador.
  test.fixme('E2E_NAV_04_el_tablero_dice_que_el_staff_elige_quien_se_queda_el_control', async ({ juego }) => {
    const { tablero } = await llegarAlSegundoTope(juego);
    await expect(tablero.page.getByText('EL STAFF ELIGE QUIÉN SE QUEDA EL CONTROL')).toBeVisible();
  });
});

/** Seis ciclos sin acierto: el primer tope mete la pregunta de reemplazo (P05) y el segundo pide elegir el control. */
async function llegarAlSegundoTope(juego: import('../support/fixtures').Juego) {
  await juego.prepararPartida();
  await juego.empezar();
  const { staff, tablero } = juego;
  const primera = juego.pregunta;
  const fallanLosDos = async () => {
    await staff.tocar(juego.boton('A'));
    await staff.tocar('NO ESTÁ');
    await staff.tocar('NO ESTÁ');
  };

  // Ciclos 1, 2 y 3 sin acierto: al tercero la pregunta se descarta y entra el reemplazo (R-CAC-09).
  for (const ciclo of [1, 2]) {
    await fallanLosDos();
    await expect.poll(() => staff.comun.ciclo).toBe(ciclo + 1);
  }
  expect(juego.pregunta.id).toBe(primera.id);
  await fallanLosDos();
  await expect.poll(() => staff.estado.casillas.map((c) => c.texto).join('|')).not.toBe(primera.respuestas.map((r) => r.texto).join('|'));
  await juego.verificar();
  expect(juego.pregunta.id).toBe('P05'); // la primera de reemplazo (D-14)
  expect(staff.comun.ciclo).toBe(1);
  expect(staff.comun.fase).toBe('CaraACara');
  expect(staff.comun.banco).toBe(0);
  expect(staff.comun.a.jugadorEnTurno).toBe('Luis'); // vuelven los capitanes

  // Otros 3 ciclos sin acierto con el reemplazo: el staff elige quién se queda el control.
  for (const ciclo of [1, 2]) {
    await fallanLosDos();
    await expect.poll(() => staff.comun.ciclo).toBe(ciclo + 1);
  }
  await fallanLosDos();
  await expect(staff.page.getByRole('heading', { name: '¿QUIÉN SE LLEVA EL CONTROL?' })).toBeVisible();
  return { staff, tablero };
}
