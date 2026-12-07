import { expect, test } from '../support/fixtures';
import { conPalabra } from '../support/pantallas';

/**
 * Una partida completa de 4 rondas (×1, ×1, ×2, ×3) jugada SOLO desde la pantalla del staff, con el tablero y el
 * presentador abiertos en otros contextos del navegador. En cada paso se compara el tablero con el staff y se
 * revisa que su DOM y sus mensajes nunca traigan el texto de una respuesta sin revelar.
 */
test('E2E_NAV_10_partida_de_4_rondas_con_multiplicadores_1_1_2_3_y_ganador', async ({ juego }) => {
  test.setTimeout(240_000);
  await juego.prepararPartida();
  const { staff, tablero, presentador } = juego;
  await juego.empezar();
  expect(staff.comun.ronda).toEqual({ numero: 1, total: 4, multiplicador: 1 });

  const terminarRonda = async (ronda: number, mult: number, banco: number, para: 'A' | 'B', marcador: [number, number]) => {
    await staff.esperarFase('FinRonda');
    await juego.verificar();
    expect(staff.comun.banco).toBe(banco);
    expect(staff.comun.ronda?.multiplicador).toBe(mult);
    expect(staff.vigia.ultima?.payload.beneficiario).toBe(para); // el servidor repartió solo al cerrar (R-BAN-02)
    expect([staff.comun.a.puntos, staff.comun.b.puntos]).toEqual(marcador);
    for (const v of [tablero.vigia, presentador!.vigia]) {
      expect([v.comun?.a.puntos, v.comun?.b.puntos]).toEqual(marcador);
    }
    await expect(tablero.page.locator('app-fin-ronda-tablero app-marcador.equipo-A .puntos')).toHaveText(String(marcador[0]));
    await expect(tablero.page.locator('app-fin-ronda-tablero app-marcador.equipo-B .puntos')).toHaveText(String(marcador[1]));
    if (ronda < 4) {
      await staff.tocar('SIGUIENTE');
      await staff.esperarFase('CaraACara');
      await juego.verificar();
      expect(staff.comun.ronda?.numero).toBe(ronda + 1);
      expect(staff.comun.banco).toBe(0);
      expect(staff.comun.xs).toBe(0);
    }
  };

  // ---- Ronda 1 (×1, P01): A gana el botón y dice TAMALES; revela todo con 2 errores en el camino. A se lleva 80.
  expect(juego.pregunta.id).toBe('P01');
  await juego.marcarPrimero('A');
  await staff.responder(1);
  await staff.esperarFase('Control');
  await juego.verificar();
  await juego.revelar(2);
  await juego.marcarX(1);
  await juego.revelar(3);
  await juego.marcarX(1);
  await juego.revelar(4, 5, 6);
  await terminarRonda(1, 1, 80, 'A', [80, 0]);

  // ---- Ronda 2 (×1, P02): A dice FRUTA (12) y B supera con VENDA (22): control de B; B revela el resto. B se lleva 93.
  expect(juego.pregunta.id).toBe('P02');
  const p2 = juego.pregunta;
  expect(p2.respuestas[3].texto).toBe('Fruta');
  expect(p2.respuestas[1].texto).toBe('Venda en los ojos');
  await juego.marcarPrimero('A');
  await staff.responder(4);
  await expect.poll(() => staff.comun.banco).toBe(12);
  await juego.verificarRapido(); // contesta B con R5
  await staff.responder(2);
  await staff.esperarFase('Control');
  await juego.verificar();
  expect(staff.comun.b.enControl).toBe(true);
  expect(staff.comun.banco).toBe(12 + 22);
  await juego.revelar(1, 3, 5, 6);
  await terminarRonda(2, 1, 93, 'B', [80, 93]);

  // ---- Ronda 3 (×2, P03): A dice la #1 (32 × 2 = 64), comete 3 errores y B roba con la #2 (20 × 2): banco 104 para B.
  expect(juego.pregunta.id).toBe('P03');
  expect(staff.comun.ronda?.multiplicador).toBe(2);
  await juego.marcarPrimero('A');
  await staff.responder(1);
  await staff.esperarFase('Control');
  await juego.verificar();
  expect(staff.comun.banco).toBe(64);
  await juego.marcarX(2);
  await staff.tocar('MARCAR X');
  await staff.esperarFase('Robo'); // R10: se responde enseguida
  await staff.tocarLocal('ACIERTO');
  await staff.responder(2);
  await terminarRonda(3, 2, 64 + 40, 'B', [80, 197]);

  // ---- Ronda 4 (×3, P04): B dice la #1 (35) y la #2 (22) = 171; 3 errores y A falla el robo: B se lleva 171.
  expect(juego.pregunta.id).toBe('P04');
  expect(staff.comun.ronda?.multiplicador).toBe(3);
  await juego.marcarPrimero('B');
  await staff.responder(1);
  await staff.esperarFase('Control');
  await juego.verificar();
  expect(staff.comun.banco).toBe(35 * 3);
  expect(staff.comun.b.enControl).toBe(true);
  await juego.revelar(2);
  expect(staff.comun.banco).toBe((35 + 22) * 3);
  await juego.marcarX(2);
  await staff.tocar('MARCAR X');
  await staff.esperarFase('Robo');
  await staff.tocar('FALLO');
  await terminarRonda(4, 3, 171, 'B', [80, 368]);

  // ---- Final: gana el de más puntos (R-FIN-01) y las tres pantallas coinciden.
  await staff.tocar('SIGUIENTE');
  await staff.esperarFase('Terminada');
  await juego.sincronizar();
  expect(staff.comun.ganador).toBe('B');
  for (const v of [staff.vigia, tablero.vigia, presentador!.vigia]) {
    expect(v.comun?.fase).toBe('Terminada');
    expect(v.comun?.ganador).toBe('B');
    expect([v.comun?.a.puntos, v.comun?.b.puntos]).toEqual([80, 368]);
  }
  await expect(tablero.page.getByText('¡TENEMOS GANADORES!')).toBeVisible();
  await expect(tablero.page.locator('.nombre', { hasText: 'Las Pozoleras' })).toBeVisible();
  await expect(tablero.page.locator('.marcador .equipo.b .cifra')).toHaveText('368');
  await expect(tablero.page.locator('.marcador .equipo.a .cifra')).toHaveText('80');
  await expect(staff.page.getByRole('heading', { name: '¡LAS POZOLERAS GANAN!' })).toBeVisible();

  // El tablero pasó por todas las fases sin recibir jamás una respuesta sin revelar.
  const fases = new Set(tablero.vigia.vistas.map((v) => v.payload.comun.fase));
  for (const f of ['Preparando', 'CaraACara', 'Control', 'Robo', 'FinRonda', 'Terminada']) expect(fases, `el tablero vio la fase ${f}`).toContain(f);
  expect(tablero.vigia.fugas).toEqual([]);
  // Barrido final sobre todos los mensajes que recibió el tablero: las respuestas que nunca salieron no aparecen.
  // (Se quitan los textos de las preguntas jugadas: una palabra como "nacimiento" puede estar en una pregunta y ser respuesta de otra.)
  let todo = tablero.vigia.tramas.join('\n').toLowerCase();
  for (const q of juego.preguntas.slice(0, 4)) todo = todo.replaceAll(q.texto.toLowerCase(), '').replaceAll(q.categoria.toLowerCase(), '');
  const reveladasEnLaPartida = new Set(
    tablero.vigia.vistas.flatMap((v) => v.payload.casillas.filter((c) => c.texto !== null).map((c) => c.texto!.toLowerCase())),
  );
  const pregunta5a12 = juego.preguntas.slice(4); // P05..P12 no se jugaron: ni una de sus respuestas pasó por el tablero
  for (const q of pregunta5a12) {
    for (const r of q.respuestas) {
      if (reveladasEnLaPartida.has(r.texto.toLowerCase())) continue;
      expect(conPalabra(todo, r.texto), `el tablero recibió "${r.texto}" de ${q.id}, que no se jugó`).toBe(false);
    }
  }
});
