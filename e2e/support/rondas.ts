import { expect, type Juego } from './fixtures';

/** Los dos equipos fallan ("No esta") en un ciclo del cara a cara: el servidor pasa al ciclo siguiente o al tope. */
export async function fallanLosDos(juego: Juego, primero: 'A' | 'B' = 'A') {
  await juego.staff.tocar(juego.boton(primero));
  await juego.staff.tocar('NO ESTÁ');
  await juego.staff.tocar('NO ESTÁ');
}

/** Tres ciclos sin acierto (el tope de R-CAC-09 / R-DES-03): tras el 3.º los dos fallan y el servidor decide qué sigue. */
export async function agotarCiclos(juego: Juego) {
  for (const ciclo of [1, 2]) {
    await fallanLosDos(juego);
    await expect.poll(() => juego.staff.comun.ciclo).toBe(ciclo + 1);
  }
  await fallanLosDos(juego);
}
/**
 * Juega la pregunta en curso de forma corta: `para` gana el boton, dice la #1 (atajo, control), revela todo el resto
 * sin errores; al revelar la última el servidor cierra la ronda y reparte el banco entero a `para` (R-BAN-02).
 */
export async function ganarRonda(juego: Juego, para: 'A' | 'B') {
  const { staff } = juego;
  await juego.marcarPrimero(para);
  await staff.responder(1);
  await staff.esperarFase('Control');
  await juego.verificar();
  const n = juego.pregunta.respuestas.length;
  await juego.revelar(...Array.from({ length: n - 1 }, (_, i) => i + 2));
  await staff.esperarFase('FinRonda');
  await juego.verificar();
  expect(juego.staff.vigia.ultima?.payload.beneficiario).toBe(para);
}

