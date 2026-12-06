import { csvConOrden } from '../support/csv';
import { CSV_EJEMPLO } from '../support/rutas';
import { expect, test } from '../support/fixtures';
import { agotarCiclos, ganarRonda } from '../support/rondas';

/**
 * Empate al final de la partida (R-FIN-01) y desempate (R-DES-01 a 03, D-14). El CSV de prueba pone primero P06 y P07
 * (100 puntos cada una): 2 rondas repartidas una a cada equipo dan 100 - 100. Reemplazos: P01 y P02; desempate: P03 y P04.
 */
test.use({ opcionesServidor: { csvTexto: csvConOrden(CSV_EJEMPLO, ['P06', 'P07', 'P01', 'P02', 'P03', 'P04']) } });

/** Dos rondas x1 empatadas 100 - 100 y SIGUIENTE hasta el desempate. */
async function llegarAlDesempate(juego: import('../support/fixtures').Juego) {
  await juego.prepararPartida({ multiplicadores: [1] }); // el ayudante deja 1 + N rondas: [1] = 2 rondas x1
  await juego.empezar();
  const { staff } = juego;
  expect(juego.pregunta.id).toBe('P06');
  await ganarRonda(juego, 'A');
  expect([staff.comun.a.puntos, staff.comun.b.puntos]).toEqual([100, 0]);
  await staff.tocar('SIGUIENTE');
  await staff.esperarFase('CaraACara');
  await juego.verificar();
  expect(juego.pregunta.id).toBe('P07');
  await ganarRonda(juego, 'B');
  expect([staff.comun.a.puntos, staff.comun.b.puntos]).toEqual([100, 100]);
  await staff.tocar('SIGUIENTE');
  await staff.esperarFase('Desempate');
  await juego.verificar();
}

test.describe('E2E-NAV-11 Empate y desempate (R-DES-01 a 03)', () => {
  test('E2E_NAV_11_empate_100_100_el_desempate_se_decide_en_la_primera_pregunta_y_no_cambia_el_marcador', async ({ juego }) => {
    await llegarAlDesempate(juego);
    const { staff, tablero, presentador } = juego;

    // R-DES-01: pregunta nueva (la primera reservada de desempate), ciclo 1, sin sumar nada.
    expect(juego.pregunta.id).toBe('P03');
    expect(staff.comun.ciclo).toBe(1);
    expect(staff.comun.banco).toBe(0);
    expect(staff.comun.ronda).not.toBeNull();
    expect(tablero.comun.fase).toBe('Desempate');
    expect(presentador!.comun.fase).toBe('Desempate');
    await expect(tablero.page.getByText('¡EMPATE!').first()).toBeVisible();

    // R-DES-02: A dice la #2 y B la #1 (mejor): gana B; el marcador sigue 100 - 100 y no hay banco.
    await juego.marcarPrimero('A');
    await staff.responder(2);
    await juego.verificar();
    expect(staff.comun.fase).toBe('Desempate'); // todavía contesta B
    expect(staff.comun.banco).toBe(0);
    await staff.responder(1);
    await staff.esperarFase('Terminada');
    await juego.sincronizar();
    for (const v of [staff.vigia, tablero.vigia, presentador!.vigia]) {
      expect(v.comun?.ganador).toBe('B');
      expect([v.comun?.a.puntos, v.comun?.b.puntos]).toEqual([100, 100]);
      expect(v.comun?.banco).toBe(0);
    }
    await expect(tablero.page.getByText('¡TENEMOS GANADORES!')).toBeVisible();
    await expect(tablero.page.locator('.marcador .equipo.a .cifra')).toHaveText('100');
    await expect(tablero.page.locator('.marcador .equipo.b .cifra')).toHaveText('100');
    expect(tablero.vigia.fugas).toEqual([]);
  });

  test('E2E_NAV_11_dos_preguntas_sin_acierto_llevan_al_sorteo_y_la_moneda_da_ganador_sin_tocar_el_marcador', async ({ juego }) => {
    await llegarAlDesempate(juego);
    const { staff, tablero, presentador } = juego;
    expect(juego.pregunta.id).toBe('P03');

    // R-DES-03: fallan los dos 3 ciclos con la 1.ª pregunta -> la 2.ª reservada (ciclo 1, cara a cara otra vez).
    await agotarCiclos(juego);
    await expect.poll(() => juego.staff.estado.casillas.map((c) => c.texto).join('|')).not.toBe(juego.preguntas.find((q) => q.id === 'P03')!.respuestas.map((r) => r.texto).join('|'));
    await juego.verificar();
    expect(staff.comun.fase).toBe('Desempate');
    expect(juego.pregunta.id).toBe('P04');
    expect(staff.comun.ciclo).toBe(1);
    expect([staff.comun.a.puntos, staff.comun.b.puntos]).toEqual([100, 100]);

    // 2.ª pregunta tambien al tope: Sorteo (no hay mas preguntas de desempate).
    await agotarCiclos(juego);
    await expect.poll(() => staff.comando('LanzarMoneda')).toBe(true);
    await juego.verificar();
    expect(staff.comun.fase).toBe('Desempate');
    expect(staff.comun.ganador).toBeNull();
    await expect(staff.page.getByRole('button', { name: /LANZAR MONEDA/ })).toBeVisible();
    await expect(tablero.page.getByText(/SORTEO CON MONEDA/)).toBeVisible();
    // El tablero y el presentador nunca vieron un ganador antes de lanzar la moneda.
    expect(tablero.vigia.vistas.every((v) => v.payload.comun.ganador === null)).toBe(true);

    // El servidor decide al azar (queda en el log); sea quien sea, las 3 pantallas coinciden y el marcador no cambia.
    await staff.tocar(/LANZAR MONEDA/);
    await staff.esperarFase('Terminada');
    await juego.sincronizar();
    const ganador = staff.comun.ganador;
    expect(['A', 'B']).toContain(ganador);
    for (const v of [staff.vigia, tablero.vigia, presentador!.vigia]) {
      expect(v.comun?.ganador).toBe(ganador);
      expect([v.comun?.a.puntos, v.comun?.b.puntos]).toEqual([100, 100]);
    }
    await expect(tablero.page.getByText('¡TENEMOS GANADORES!')).toBeVisible();
    expect(tablero.vigia.fugas).toEqual([]);
  });
});
