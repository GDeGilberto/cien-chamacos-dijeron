import { expect, test } from '../support/fixtures';

for (const vp of [
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
]) {
  test(`E2E_NAV_21_el_tablero_a_${vp.width}x${vp.height}_no_tiene_recortes_en_ningun_momento_de_la_partida`, async ({ juego }) => {
    await juego.prepararPartida({ presentador: false, multiplicadores: [1], viewportTablero: vp });
    const { staff, tablero } = juego;
    await tablero.verificarSinRecortes(); // bienvenida

    await staff.tocar('EMPEZAR PARTIDA');
    await expect.poll(() => staff.comun.ronda?.numero).toBe(0);
    await juego.sincronizar();
    await tablero.verificarSinRecortes(); // reglas / presentación
    await staff.tocar('SIGUIENTE');
    await staff.esperarFase('CaraACara');
    await juego.sincronizar();
    await tablero.verificarSinRecortes(); // cara a cara

    await juego.marcarPrimero('A');
    await staff.responder(1);
    await staff.esperarFase('Control');
    await juego.revelar(2);
    await tablero.verificarSinRecortes(); // ronda con respuestas
    await juego.marcarX(2);
    await expect.poll(() => tablero.comun.xs).toBe(2);
    await tablero.verificarSinRecortes(); // con X
    await staff.tocar('MARCAR X');
    await staff.esperarFase('Robo');
    await tablero.verificarSinRecortes(); // robo
    await staff.tocarLocal('FALLO');
    await staff.esperarFase('FinRonda');
    await expect.poll(() => tablero.comun.fase).toBe('FinRonda');
    await tablero.verificarSinRecortes(); // fin de ronda
  });
}
