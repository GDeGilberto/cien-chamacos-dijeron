import { expect, type Juego } from './fixtures';

/** Los dos equipos fallan ("No esta") en el cara a cara: en la ronda entra la muerte súbita (R-CAC-13); en el desempate, el ciclo siguiente. */
export async function fallanLosDos(juego: Juego, primero: 'A' | 'B' = 'A') {
  await juego.staff.tocar(juego.boton(primero));
  await juego.staff.tocar('NO ESTÁ');
  await juego.staff.tocar('NO ESTÁ');
}

/**
 * Fallan los dos y luego `ciclos` ciclos completos de muerte súbita sin acierto (una respuesta fallada de cada equipo, R-CAC-13).
 * Con `ciclosMuerteSubita` = `ciclos` configurado en la partida, el último "No está" cambia la pregunta (R-CAC-14).
 */
export async function muerteSubitaSinAcierto(juego: Juego, ciclos = 1) {
  await fallanLosDos(juego);
  for (let i = 0; i < ciclos; i++) {
    await juego.staff.tocar('NO ESTÁ');
    await juego.staff.tocar('NO ESTÁ');
  }
}

/** Tres ciclos sin acierto en el DESEMPATE (el tope de R-DES-03): tras el 3.º los dos fallan y el servidor decide qué sigue. */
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

