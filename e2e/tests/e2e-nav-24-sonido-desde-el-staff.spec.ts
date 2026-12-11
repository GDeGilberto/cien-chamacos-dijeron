import { expect, test } from '../support/fixtures';

type ConAudio = { audio?: { volumen: number; silenciado: boolean; musica: boolean; efectos: boolean; volumenMusica: number } | null; tablero?: { conectado: boolean; sonidoActivo: boolean } };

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
  expect(audioStaff()).toEqual({ volumen: 70, silenciado: false, musica: true, efectos: true, volumenMusica: 100 });
  // D-51: el staff sabe que el proyector está conectado; el sonido sigue sin activar (no hubo clic en el tablero).
  await expect.poll(() => (staff.vigia.estado as unknown as ConAudio).tablero?.conectado).toBe(true);
  expect((staff.vigia.estado as unknown as ConAudio).tablero?.sonidoActivo).toBe(false);
  const turno = staff.comun.turnoId;

  await staff.masAcciones();
  // Música y efectos se apagan por separado.
  await staff.page.getByRole('switch', { name: 'Música de fondo' }).click();
  await expect.poll(() => audioTablero()?.musica).toBe(false);
  // El staff debe haber recibido también su vista nueva: mientras tanto hay un comando en vuelo y el siguiente se descarta.
  await expect.poll(() => audioStaff()?.musica).toBe(false);
  await staff.page.getByRole('switch', { name: 'Efectos de sonido' }).click();
  await expect.poll(() => audioTablero()?.efectos).toBe(false);
  await expect.poll(() => audioStaff()?.efectos).toBe(false);

  // D-51: la música y los efectos tienen cada uno su barra.
  const volumenMusica = staff.page.getByLabel('Volumen de la música');
  await volumenMusica.fill('30');
  await expect.poll(() => audioTablero()?.volumenMusica).toBe(30);
  await expect.poll(() => audioStaff()?.volumenMusica).toBe(30);
  const volumen = staff.page.getByLabel('Volumen de los efectos');
  await volumen.fill('25');
  await expect.poll(() => audioTablero()).toEqual({ volumen: 25, silenciado: false, musica: false, efectos: false, volumenMusica: 30 });
  // El staff recibe su vista un instante después que el tablero: también se espera.
  await expect.poll(() => audioStaff()).toEqual({ volumen: 25, silenciado: false, musica: false, efectos: false, volumenMusica: 30 });

  // El silencio general deshabilita los demás controles y conserva sus valores.
  await staff.page.getByRole('switch', { name: 'Silenciar todo el tablero' }).click();
  await expect.poll(() => audioTablero()).toEqual({ volumen: 25, silenciado: true, musica: false, efectos: false, volumenMusica: 30 });
  await expect.poll(() => audioStaff()?.silenciado).toBe(true);
  await expect(staff.page.getByRole('switch', { name: 'Música de fondo' })).toBeDisabled();
  await expect(staff.page.getByRole('switch', { name: 'Efectos de sonido' })).toBeDisabled();
  await expect(volumen).toBeDisabled();
  await expect(volumenMusica).toBeDisabled();

  // No es una acción de la partida: el turno, el marcador y el Deshacer quedan igual.
  expect(staff.comun.turnoId).toBe(turno);
  await staff.page.keyboard.press('Escape');
});
