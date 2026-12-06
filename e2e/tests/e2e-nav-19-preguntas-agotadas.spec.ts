import { readFileSync } from 'node:fs';
import { leerPreguntasDeTexto } from '../support/csv';
import { CSV_EJEMPLO } from '../support/rutas';
import { conPalabra } from '../support/pantallas';
import { expect, test, type Juego } from '../support/fixtures';
import { agotarCiclos, ganarRonda } from '../support/rondas';

/**
 * Preguntas agotadas (R-PRG-03, R-CAC-09, D-14, D-20). CSV de prueba con 8 preguntas: 3 rondas + 2 de reemplazo (P04, P05)
 * + 2 de desempate (P06, P07) y solo P08 libre. Las rondas 1 y 2 gastan los dos reemplazos al llegar al tope de 3 ciclos;
 * en la ronda 3 ya no hay reemplazo: el servidor pausa y el staff elige a mano.
 */
const CSV_8 = readFileSync(CSV_EJEMPLO, 'utf8').replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim()).slice(0, 9).join('\n') + '\n';
test.use({ opcionesServidor: { csvTexto: CSV_8 } });

/** Rondas 1 y 2 con tope (reemplazos P04 y P05) y ronda 3 con tope: PreguntasAgotadas. */
async function llegarAAgotadas(juego: Juego) {
  await juego.prepararPartida({ multiplicadores: [1, 1] }); // 1 + 2 = 3 rondas
  await juego.empezar();
  const { staff } = juego;
  for (const [ronda, reemplazo, para] of [[1, 'P04', 'A'], [2, 'P05', 'B']] as const) {
    const original = juego.pregunta;
    expect(original.id).toBe(`P0${ronda}`);
    await agotarCiclos(juego);
    await expect.poll(() => staff.estado.casillas.map((c) => c.texto).join('|')).not.toBe(original.respuestas.map((r) => r.texto).join('|'));
    await juego.verificar();
    expect(juego.pregunta.id).toBe(reemplazo);
    expect(staff.comun.fase).toBe('CaraACara');
    await ganarRonda(juego, para);
    await staff.tocar('SIGUIENTE');
    await staff.esperarFase('CaraACara');
    await juego.verificar();
  }
  expect(juego.pregunta.id).toBe('P03');
  await agotarCiclos(juego);
  await staff.esperarFase('PreguntasAgotadas');
  await juego.sincronizar();
}

test.describe('E2E-NAV-19 Preguntas agotadas (R-PRG-03)', () => {
  test('E2E_NAV_19_sin_reemplazo_el_servidor_pausa_y_el_staff_elige_a_mano_la_pregunta_libre', async ({ juego }) => {
    const preguntas = leerPreguntasDeTexto(CSV_8);
    await llegarAAgotadas(juego);
    const { staff, tablero, presentador } = juego;
    const p8 = preguntas.find((q) => q.id === 'P08')!;

    // Pausa sin relojes; el staff ve la pregunta libre y puede elegirla; el tablero solo dice "un momento".
    expect(staff.comun.reloj).toBeNull();
    expect(staff.comandos).toContain('ElegirPregunta');
    expect(staff.comandos).not.toContain('MarcarX');
    await expect(staff.page.getByRole('heading', { name: 'SE AGOTARON LAS PREGUNTAS' })).toBeVisible();
    await expect(staff.page.getByRole('button', { name: new RegExp(p8.texto.slice(0, 25)) })).toBeVisible();
    expect(tablero.vigia.estado.casillas.every((c) => c.texto === null && c.puntos === null)).toBe(true);
    for (const v of [tablero.vigia, presentador!.vigia]) expect(v.comun?.fase).toBe('PreguntasAgotadas');
    await expect(tablero.page.getByText('UN MOMENTO').first()).toBeVisible();
    // Anti-fuga: ni la pregunta libre ni sus respuestas pasaron por el tablero, ni siquiera en esta pausa.
    const html = await tablero.html();
    expect(html).not.toContain(p8.texto.toLowerCase());
    for (const r of p8.respuestas) expect(conPalabra(html, r.texto), `el tablero muestra "${r.texto}" de P08`).toBe(false);
    expect(tablero.vigia.fugas).toEqual([]);

    // R-PRG-03: ElegirPregunta(P08) -> cara a cara con P08, ciclo 1, botones abiertos.
    await staff.tocar(new RegExp(p8.texto.slice(0, 25)));
    await staff.esperarFase('CaraACara');
    await juego.verificar();
    expect(juego.pregunta.id).toBe('P08');
    expect(staff.comun.ciclo).toBe(1);
    expect(staff.comun.banco).toBe(0);
    expect(staff.comun.primeroEnCara).toBeNull();
    expect(await tablero.contiene(p8.texto)).toBe(false); // la pregunta sigue oculta hasta marcar quién ganó el botón

    // La elegida queda usada en la partida: se juega la ronda 3 con ella (A: P04 97 + P08 95) y gana A, sin repetir preguntas.
    const total = p8.respuestas.reduce((t, r) => t + r.puntos, 0);
    expect(total).toBe(95);
    await ganarRonda(juego, 'A');
    expect([staff.comun.a.puntos, staff.comun.b.puntos]).toEqual([97 + 95, 95]);
    await staff.tocar('SIGUIENTE');
    await staff.esperarFase('Terminada');
    await juego.sincronizar();
    expect(staff.comun.ganador).toBe('A');
    const jugadas = new Set(staff.vigia.vistas.map((v) => v.payload.casillas.map((c) => c.texto).join('|')));
    expect(tablero.vigia.fugas).toEqual([]);
    expect(jugadas.size).toBeGreaterThanOrEqual(5); // P01, P04, P02, P05, P03 y P08 aparecieron como preguntas distintas
  });

  test('E2E_NAV_19_la_elegida_cuenta_como_reemplazo_de_la_ronda_otro_tope_pide_asignar_el_control_y_sigue_con_la_misma_pregunta', async ({ juego }) => {
    const p8 = leerPreguntasDeTexto(CSV_8).find((q) => q.id === 'P08')!;
    await llegarAAgotadas(juego);
    const { staff, tablero } = juego;
    await staff.tocar(new RegExp(p8.texto.slice(0, 25)));
    await staff.esperarFase('CaraACara');
    await agotarCiclos(juego);
    await juego.sincronizar();
    // R-CAC-09: la pregunta elegida ya es el reemplazo de esta ronda; otro tope no vuelve a PreguntasAgotadas.
    expect(staff.comun.fase).toBe('CaraACara');
    await expect(staff.page.getByRole('heading', { name: '¿QUIÉN SE LLEVA EL CONTROL?' })).toBeVisible();
    expect(staff.comandos).toContain('AsignarControl');
    expect(staff.comandos).not.toContain('ElegirPregunta');
    expect(juego.pregunta.id).toBe('P08');
    await juego.verificar();
    await staff.tocar(juego.boton('B'));
    await staff.esperarFase('Control');
    await juego.verificar();
    expect(staff.comun.b.enControl).toBe(true);
    expect(juego.pregunta.id).toBe('P08');
    expect(tablero.vigia.fugas).toEqual([]);
  });
});
