import { expect, test } from '../support/fixtures';

type ConAudio = { audio?: { volumen: number; silenciado: boolean; musica: boolean } | null };

/**
 * D-41: el staff ajusta el sonido del tablero desde «Más acciones». El ajuste no es parte de la partida:
 * solo cambia `audio` en las vistas (tablero y staff), sin gastar turno ni tocar el marcador.
 */
test('E2E_NAV_24_el_staff_silencia_y_baja_el_volumen_del_tablero_sin_tocar_la_partida', async ({ juego }) => {
  await juego.prepararPartida();
  await juego.empezar();
  const { staff, tablero } = juego;
  const audioTablero = () => (tablero.vigia.estado as unknown as ConAudio).audio ?? null;
  const audioStaff = () => (staff.vigia.estado as unknown as ConAudio).audio ?? null;

  // Nadie lo tocó: el tablero usa sus preferencias locales y el staff ve los valores de arranque.
  expect(audioTablero()).toBeNull();
  expect(audioStaff()).toEqual({ volumen: 70, silenciado: false, musica: true });
  const turno = staff.comun.turnoId;

  await staff.masAcciones();
  await staff.page.getByRole('switch', { name: 'Silenciar el tablero' }).click();
  await expect.poll(() => audioTablero()).toEqual({ volumen: 70, silenciado: true, musica: true });

  await staff.page.getByRole('switch', { name: 'Música de fondo' }).click();
  await expect.poll(() => audioTablero()?.musica).toBe(false);
  // El staff debe haber recibido también su vista nueva: mientras tanto hay un comando en vuelo y el siguiente se descarta.
  await expect.poll(() => audioStaff()?.musica).toBe(false);

  const volumen = staff.page.getByLabel('Volumen');
  await volumen.fill('25');
  await expect.poll(() => audioTablero()).toEqual({ volumen: 25, silenciado: true, musica: false });
  // El staff recibe su vista un instante después que el tablero: también se espera.
  await expect.poll(() => audioStaff()).toEqual({ volumen: 25, silenciado: true, musica: false });

  // No es una acción de la partida: el turno, el marcador y el Deshacer quedan igual.
  expect(staff.comun.turnoId).toBe(turno);
  await staff.page.keyboard.press('Escape');
});
