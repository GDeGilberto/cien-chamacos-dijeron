import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test, type Juego } from '../support/fixtures';
import { abrirPreguntasComoAdmin, CON_SUPERADMIN } from '../support/admin';

/**
 * Orden de las preguntas (D-42, D-43): /staff/preguntas las ordena (asa y flechas del teclado sobre el asa) o las revuelve y reescribe
 * preguntas.csv; la partida con "Preguntas en orden aleatorio" apagado las usa en el orden de la lista.
 */

const idsDelCsv = (juego: Juego) =>
  readFileSync(join(juego.servidor.dir, 'preguntas.csv'), 'utf8')
    .split('\n')
    .slice(1)
    .filter((l) => l.trim())
    .map((l) => l.split(',')[0]);

const idsEnPantalla = (page: Page) => page.locator('.item').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset['id']!));

async function abrirPreguntas(juego: Juego, viewport = { width: 390, height: 844 }): Promise<Page> {
  const ctx = await juego.contexto(viewport);
  const page = await abrirPreguntasComoAdmin(juego, ctx);
  await expect(page.getByRole('heading', { name: 'PREGUNTAS', exact: true })).toBeVisible();
  await expect(page.locator('.item')).toHaveCount(12);
  return page;
}

test.describe('E2E-NAV-25 Orden de las preguntas (D-42, D-43)', () => {
  test.use({ opcionesServidor: CON_SUPERADMIN });

  test('E2E_NAV_25_las_flechas_del_asa_reordenan_y_el_csv_exportado_lo_refleja', async ({ juego }) => {
    const page = await abrirPreguntas(juego);
    const original = idsDelCsv(juego);
    expect(original.slice(0, 4)).toEqual(['P01', 'P02', 'P03', 'P04']);
    await expect(page.getByTestId('posicion')).toHaveCount(0);
    await expect(page.locator('.flecha')).toHaveCount(0); // ya no hay botones subir/bajar

    const mover = async (id: string, tecla: 'ArrowUp' | 'ArrowDown') => {
      // La pantalla debe haber terminado el movimiento anterior (reflejar el archivo) antes de aceptar otra tecla.
      await expect.poll(() => idsEnPantalla(page)).toEqual(idsDelCsv(juego));
      // Mientras guarda, el asa está deshabilitada y la pantalla descarta las teclas: esperar a que se habilite.
      await expect(page.locator(`[data-asa="${id}"]`)).toBeEnabled();
      await page.locator(`[data-asa="${id}"]`).focus();
      await page.keyboard.press(tecla);
    };
    // P03 sube dos lugares y P01 baja uno: P03, P02, P01, P04...
    await mover('P03', 'ArrowUp');
    await expect.poll(() => idsDelCsv(juego).slice(0, 3)).toEqual(['P01', 'P03', 'P02']);
    await expect(page.locator('[data-asa="P03"]')).toBeFocused();
    await expect.poll(() => idsEnPantalla(page)).toEqual(idsDelCsv(juego));
    await expect(page.locator('[data-asa="P03"]')).toBeEnabled();
    await page.keyboard.press('ArrowUp');
    await expect.poll(() => idsDelCsv(juego).slice(0, 3)).toEqual(['P03', 'P01', 'P02']);
    await mover('P01', 'ArrowDown');
    await expect.poll(() => idsDelCsv(juego).slice(0, 4)).toEqual(['P03', 'P02', 'P01', 'P04']);
    await expect(page.getByTestId('anuncio')).toContainText('en la posición 3 de 12.');
    expect(await idsEnPantalla(page)).toEqual(idsDelCsv(juego));

    // El CSV exportado trae el mismo orden y el mismo contenido.
    await page.getByRole('button', { name: 'Acciones', exact: true }).click();
    const [descarga] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar CSV' }).click()]);
    const exportado = readFileSync((await descarga.path())!, 'utf8').replace(/^﻿/, '').split('\n').slice(1).filter((l) => l.trim());
    expect(exportado.map((l) => l.split(',')[0])).toEqual(idsDelCsv(juego));
    expect([...original].sort()).toEqual([...idsDelCsv(juego)].sort());

    // Al recargar sigue así (lo guardó el servidor).
    await page.reload();
    await expect(page.locator('.item').first()).toHaveAttribute('data-id', 'P03');
  });

  test('E2E_NAV_25_arrastrar_el_asa_con_el_mouse_ordena_y_con_filtro_ordena_dentro_de_lo_visible', async ({ juego }) => {
    // Pantalla alta: las filas quedan a la vista (cerca del borde, arrastrar desplaza la página).
    const page = await abrirPreguntas(juego, { width: 390, height: 1800 });
    const asa = page.locator('[data-asa="P01"]');
    const destino = page.locator('li[data-fila]').nth(2);
    const a = (await asa.boundingBox())!;
    const d = (await destino.boundingBox())!;
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(a.x + a.width / 2, d.y + d.height * 0.8, { steps: 8 });
    await page.mouse.up();
    await expect.poll(() => idsDelCsv(juego).slice(0, 3)).toEqual(['P02', 'P03', 'P01']);

    // Con un filtro se ordena dentro de lo visible: las demás preguntas conservan su lugar y REVOLVER sigue apagado.
    await page.locator('.chip[data-categoria="Navidad"]').click();
    await expect(page.getByTestId('ayuda-orden')).toHaveText('Arrastra el asa para ordenar dentro de Navidad. Las preguntas de otras categorías no se mueven.');
    await expect(page.getByRole('button', { name: 'REVOLVER', exact: true })).toBeDisabled();
    const visibles = await page.locator('.item').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset['id']!));
    expect(visibles.length).toBeGreaterThan(1);
    const [primera, segunda] = visibles;
    const asaPrimera = page.locator(`[data-asa="${primera}"]`);
    await expect(asaPrimera).toBeEnabled();
    const antes = idsDelCsv(juego);
    const esperado = antes.map((id) => (id === primera ? segunda : id === segunda ? primera : id));
    await asaPrimera.focus();
    await page.keyboard.press('ArrowDown');
    await expect.poll(() => idsDelCsv(juego)).toEqual(esperado);
    await page.locator('.chip[data-categoria=""]').click();
    await expect(page.locator('[data-asa="P03"]')).toBeEnabled();
  });

  test('E2E_NAV_25_revolver_pide_confirmacion_cambia_el_orden_y_conserva_las_preguntas', async ({ juego }) => {
    const page = await abrirPreguntas(juego);
    const antes = idsDelCsv(juego);

    await page.getByRole('button', { name: 'REVOLVER', exact: true }).click();
    await expect(page.getByText('¿REVOLVER LAS PREGUNTAS?')).toBeVisible();
    await page.getByRole('button', { name: 'No revolver' }).click();
    expect(idsDelCsv(juego)).toEqual(antes); // cancelar no toca nada

    await page.getByRole('button', { name: 'REVOLVER', exact: true }).click();
    await page.getByRole('button', { name: 'SÍ, REVOLVER' }).click();
    await expect(page.getByText('Preguntas revueltas.')).toBeVisible();
    const despues = idsDelCsv(juego);
    expect(despues).not.toEqual(antes);
    expect([...despues].sort()).toEqual([...antes].sort());
    expect(await idsEnPantalla(page)).toEqual(despues);
  });

  test('E2E_NAV_25_nueva_partida_con_el_aleatorio_apagado_usa_el_orden_de_la_lista', async ({ juego }) => {
    const page = await abrirPreguntas(juego);
    // P05 pasa a ser la primera de la lista (4 flechas hacia arriba sobre su asa).
    await page.locator('[data-asa="P05"]').focus();
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press('ArrowUp');
      await expect.poll(() => idsDelCsv(juego).indexOf('P05')).toBe(3 - i);
      // El archivo cambia antes de que la pantalla termine de guardar, y mientras guarda descarta las teclas.
      // El anuncio aparece justo al terminar (y ahí vuelve el foco al asa): esperarlo antes de la siguiente tecla.
      await expect(page.getByTestId('anuncio')).toContainText(`en la posición ${4 - i} de 12.`);
      await expect(page.locator('[data-asa="P05"]')).toBeEnabled();
      await expect(page.locator('[data-asa="P05"]')).toBeFocused();
    }
    await expect.poll(() => idsDelCsv(juego)[0]).toBe('P05');
    const orden = idsDelCsv(juego);

    const staff = await juego.abrirStaff();
    // La pantalla trae el interruptor activado y su ayuda.
    const interruptor = staff.page.getByRole('switch', { name: 'Preguntas en orden aleatorio' });
    await expect(interruptor).toBeChecked();
    await expect(staff.page.getByText('Si lo apagas, salen en el orden de la lista de Preguntas.')).toBeVisible();

    await staff.crearPartida(undefined, undefined, undefined, false);
    await staff.tocar('EMPEZAR PARTIDA');
    await staff.tocar('SIGUIENTE');
    await staff.esperarFase('CaraACara');
    expect(juego.pregunta.id).toBe(orden[0]);
  });

  test('E2E_NAV_25_solo_un_admin_puede_ordenar_o_revolver', async ({ juego }) => {
    await juego.abrirStaff();
    await juego.abrirTablero();
    await juego.abrirPresentador();
    for (const [pantalla, estado] of [[juego.tablero.page, 401], [juego.presentador!.page, 403]] as const) {
      expect((await pantalla.request.put('/api/preguntas/orden', { data: { ids: ['P01'] } })).status()).toBe(estado);
      expect((await pantalla.request.post('/api/preguntas/revolver')).status()).toBe(estado);
    }

    // El PIN de staff tampoco (403).
    expect((await juego.staff.page.request.put('/api/preguntas/orden', { data: { ids: ['P01'] } })).status()).toBe(403);

    // Una lista que no son los mismos ids no toca el archivo (400 repetidos, 409 si falta alguno).
    const antes = idsDelCsv(juego);
    const admin = (await abrirPreguntas(juego)).request;
    expect((await admin.put('/api/preguntas/orden', { data: { ids: ['P01', 'P01'] } })).status()).toBe(400);
    expect((await admin.put('/api/preguntas/orden', { data: { ids: antes.slice(1) } })).status()).toBe(409);
    expect(idsDelCsv(juego)).toEqual(antes);
  });
});
