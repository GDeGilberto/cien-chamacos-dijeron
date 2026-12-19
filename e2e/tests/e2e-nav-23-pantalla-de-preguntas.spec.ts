import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, test, type Juego } from '../support/fixtures';
import { abrirPreguntasComoAdmin, CON_SUPERADMIN } from '../support/admin';

/**
 * Pantalla de preguntas (D-40): /staff/preguntas edita preguntas.csv del servidor. Solo cuentas admin (R-ADM-03); los cambios
 * aplican desde la siguiente partida y la partida en curso conserva su copia (D-34).
 */

const csvDelServidor = (juego: Juego) => readFileSync(join(juego.servidor.dir, 'preguntas.csv'), 'utf8');
const respaldos = (juego: Juego) => readdirSync(join(juego.servidor.dir, 'respaldos')).filter((f) => f.startsWith('preguntas-'));

/** Una persona con la sesión del superadmin (R-ADM-03): el PIN de staff ya no abre las preguntas. */
async function abrirPreguntas(juego: Juego): Promise<Page> {
  const page = await abrirPreguntasComoAdmin(juego, await juego.contexto());
  await expect(page.getByRole('heading', { name: 'PREGUNTAS', exact: true })).toBeVisible();
  return page;
}

async function mantener(page: Page, boton: Locator) {
  const caja = (await boton.boundingBox())!;
  await page.mouse.move(caja.x + caja.width / 2, caja.y + caja.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1100);
  await page.mouse.up();
}

async function llenar(page: Page, categoria: string, pregunta: string, respuestas: [string, string][]) {
  await page.locator('#ed-categoria').fill(categoria);
  await page.locator('#ed-pregunta').fill(pregunta);
  for (const [i, [texto, puntos]] of respuestas.entries()) {
    if ((await page.locator('.fila').count()) <= i) await page.getByRole('button', { name: 'Agregar respuesta' }).click();
    await page.locator(`#ed-r-texto-${i}`).fill(texto);
    await page.locator(`#ed-r-puntos-${i}`).fill(puntos);
  }
}

test.describe('E2E-NAV-23 Pantalla de preguntas (D-40)', () => {
  test.use({ opcionesServidor: CON_SUPERADMIN });

  test('E2E_NAV_23_solo_un_admin_ve_las_preguntas_y_el_pin_de_staff_ya_no_las_abre', async ({ juego }) => {
    const staff = await juego.abrirStaff();
    await juego.abrirTablero();
    await juego.abrirPresentador();

    // Anti-fuga: sin sesión (tablero) 401 y el presentador 403; ninguno recibe respuestas.
    for (const [pantalla, estado] of [[juego.tablero.page, 401], [juego.presentador!.page, 403]] as const) {
      for (const ruta of ['/api/preguntas', '/api/preguntas/exportar']) {
        const r = await pantalla.request.get(ruta);
        expect(r.status(), ruta).toBe(estado);
        expect(await r.text()).not.toMatch(/Tamales/i);
      }
    }

    // El PIN de staff ya no basta (403) y Nueva partida no ofrece el enlace; el admin entra directo a la pantalla.
    for (const ruta of ['/api/preguntas', '/api/preguntas/exportar']) {
      const r = await staff.page.request.get(ruta);
      expect(r.status(), ruta).toBe(403);
      expect(await r.text()).not.toMatch(/Tamales/i);
    }
    await expect(staff.page.getByRole('link', { name: /^Preguntas/ })).toHaveCount(0);
    const admin = { page: await abrirPreguntas(juego) };
    await expect(admin.page.getByTestId('total')).toHaveText('12 preguntas');
    await expect(admin.page.getByText('Los cambios aplican desde la siguiente partida. Las partidas en curso no se alteran.')).toBeVisible();
    await expect(admin.page.getByTestId('pocas')).toHaveCount(0);

    // Buscador y filtro por categoría.
    await admin.page.getByLabel('Buscar').fill('pinata');
    await expect(admin.page.locator('.item')).toHaveCount(1);
    await expect(admin.page.locator('.item[data-id="P02"]')).toBeVisible();
    await admin.page.getByLabel('Buscar').fill('');
    await admin.page.locator('.chip[data-categoria="Navidad"]').click();
    await expect(admin.page.locator('.item')).toHaveCount(3);
    // Selección múltiple: otra categoría se suma, el contador cuenta y Todas lo limpia.
    await admin.page.locator('.chip:not([data-categoria="Navidad"]):not([data-categoria=""])').first().click();
    await expect(admin.page.getByTestId('contador-categorias')).toHaveText('2 seleccionadas');
    expect(await admin.page.locator('.item').count()).toBeGreaterThan(3);
    await admin.page.locator('.chip[data-categoria=""]').click();
    await expect(admin.page.locator('.item')).toHaveCount(12);
    // Cada fila muestra el texto de la pregunta, sin id, posición ni primera respuesta.
    const fila = admin.page.locator('li[data-fila]').first();
    await expect(fila).not.toContainText('P01');
    await expect(fila).not.toContainText(juego.preguntas[0].respuestas[0].texto);

    // El tablero no tiene la pantalla: /staff/preguntas le pide el PIN.
    await juego.tablero.page.goto('/staff/preguntas');
    await expect(juego.tablero.page.getByRole('heading', { name: 'ENTRA CON TU PIN' })).toBeVisible();
  });

  test('E2E_NAV_23_crear_editar_y_eliminar_y_la_siguiente_partida_usa_el_cambio', async ({ juego }) => {
    const page = await abrirPreguntas(juego);

    // Crear: validación en vivo y luego guardar.
    await page.getByRole('button', { name: 'AGREGAR PREGUNTA' }).click();
    await page.getByRole('button', { name: 'GUARDAR' }).click();
    await expect(page.getByText('Falta la categoría')).toBeVisible();
    await llenar(page, 'E2E', 'Nombra algo que solo existe en la prueba', [['Uno', '30'], ['Dos', '30'], ['Tres', '10']]);
    await expect(page.getByText('no pueden repetirse').first()).toBeVisible();
    await page.locator('#ed-r-puntos-1').fill('20');
    await expect(page.getByText('no pueden repetirse')).toHaveCount(0);
    await page.getByRole('button', { name: 'GUARDAR' }).click();
    await expect(page.getByText('Pregunta P13 guardada.')).toBeVisible();
    await expect(page.getByTestId('total')).toHaveText('13 preguntas');
    expect(csvDelServidor(juego)).toContain('P13,E2E,Nombra algo que solo existe en la prueba,Uno,30,Dos,20,Tres,10');
    expect(respaldos(juego)).toHaveLength(1);

    // Editar P01: cambia su respuesta más alta.
    const original = juego.preguntas[0];
    await page.locator('.item[data-id="P01"]').click();
    await expect(page.locator('#ed-r-texto-0')).toHaveValue(new RegExp(`^${original.respuestas[0].texto}$`, 'i'));
    await page.locator('#ed-r-texto-0').fill('Tamales editados en e2e');
    await page.getByRole('button', { name: 'GUARDAR' }).click();
    await expect(page.getByText('Pregunta P01 guardada.')).toBeVisible();
    expect(csvDelServidor(juego)).toContain('Tamales editados en e2e');
    expect(respaldos(juego)).toHaveLength(2);

    // Eliminar P13 pide mantener pulsado: un toque no basta.
    await page.locator('.item[data-id="P13"]').click();
    await page.getByRole('button', { name: 'Eliminar pregunta' }).click();
    await expect(page.getByText('¿ELIMINAR ESTA PREGUNTA?')).toBeVisible();
    await page.getByRole('button', { name: 'MANTÉN PULSADO PARA ELIMINAR' }).click();
    await page.waitForTimeout(300);
    expect(csvDelServidor(juego)).toContain('P13,');
    await mantener(page, page.getByRole('button', { name: 'MANTÉN PULSADO PARA ELIMINAR' }));
    await expect(page.getByText('Pregunta P13 eliminada.')).toBeVisible();
    await expect(page.getByTestId('total')).toHaveText('12 preguntas');
    expect(csvDelServidor(juego)).not.toContain('P13,');

    // Exportar baja el CSV con el encabezado de siempre.
    await page.getByRole('button', { name: 'Acciones', exact: true }).click();
    const [descarga] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar CSV' }).click()]);
    const exportado = readFileSync((await descarga.path())!, 'utf8').replace(/^﻿/, '');
    expect(exportado.startsWith('id,categoria,pregunta,respuesta1,puntos1,')).toBe(true);
    expect(exportado).toContain('Tamales editados en e2e');

    // La siguiente partida usa el cambio.
    const staff = await juego.abrirStaff();
    await staff.crearPartida();
    await staff.tocar('EMPEZAR PARTIDA');
    await staff.tocar('SIGUIENTE');
    await staff.esperarFase('CaraACara');
    await expect.poll(() => staff.estado.casillas[0].texto?.toLowerCase()).toBe('tamales editados en e2e');
  });

  test('E2E_NAV_23_la_partida_en_curso_conserva_su_copia_de_las_preguntas', async ({ juego }) => {
    await juego.prepararPartida();
    await juego.empezar();
    const antes = juego.staff.estado.casillas.map((c) => c.texto);

    const page = await abrirPreguntas(juego);
    await page.locator('.item[data-id="P01"]').click();
    await page.locator('#ed-r-texto-0').fill('Cambio durante la partida');
    await page.getByRole('button', { name: 'GUARDAR' }).click();
    await expect(page.getByText('Pregunta P01 guardada.')).toBeVisible();
    expect(csvDelServidor(juego)).toContain('Cambio durante la partida');

    // El staff recarga: sigue con las respuestas con las que empezó la partida (D-34).
    await juego.staff.page.reload();
    await juego.staff.esperarFase('CaraACara');
    await expect.poll(() => juego.staff.estado.casillas.map((c) => c.texto)).toEqual(antes);
    expect(antes.join('|').toLowerCase()).not.toContain('cambio durante la partida');
  });

  test('E2E_NAV_23_importar_un_csv_con_una_linea_invalida_y_avisar_si_quedan_menos_de_8', async ({ juego }) => {
    const page = await abrirPreguntas(juego);
    const encabezado = 'id,categoria,pregunta,respuesta1,puntos1,respuesta2,puntos2,respuesta3,puntos3';
    const csv = [
      encabezado,
      'N1,Importada,Primera importada,A,30,B,20,C,10',
      'N2,Importada,Con puntos iguales,A,30,B,30,C,10',
      'N3,Importada,"Con coma, y comillas ""dobles""",A,30,B,20,C,10',
    ].join('\n');

    await page.getByRole('button', { name: 'Acciones', exact: true }).click();

    await page.getByRole('button', { name: 'Importar CSV' }).click();
    await page.locator('#imp-archivo').setInputFiles({ name: 'nuevas.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'utf8') });

    // Vista previa: no cambia nada hasta confirmar.
    await expect(page.getByTestId('validas')).toHaveText('2 preguntas válidas');
    await expect(page.getByTestId('invalidas')).toHaveText('1 línea inválida');
    await expect(page.locator('.errores')).toContainText('Línea 3');
    await expect(page.locator('.errores')).toContainText('no se permiten puntos repetidos');
    expect(csvDelServidor(juego)).not.toContain('Primera importada');
    expect(respaldos(juego)).toHaveLength(0);

    await page.getByRole('button', { name: 'IMPORTAR LAS VÁLIDAS' }).click();
    await expect(page.getByText(/Importación lista: 2 preguntas válidas/)).toBeVisible();
    await expect(page.getByTestId('total')).toHaveText('14 preguntas');
    const guardado = csvDelServidor(juego);
    expect(guardado).toContain('Primera importada');
    expect(guardado).toContain('"Con coma, y comillas ""dobles"""');
    expect(guardado).not.toContain('Con puntos iguales');
    expect(respaldos(juego)).toHaveLength(1);

    // Reemplazar todo con solo 2 válidas: se permite, pero avisa del mínimo (D-14).
    await page.getByRole('button', { name: 'Acciones', exact: true }).click();
    await page.getByRole('button', { name: 'Importar CSV' }).click();
    await page.locator('#imp-archivo').setInputFiles({ name: 'nuevas.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'utf8') });
    await page.getByText('Reemplazar todo').click();
    await expect(page.getByTestId('previa')).toContainText('el banco quedaría con 2');
    await expect(page.getByTestId('previa')).toContainText('al menos 8');
    await page.getByRole('button', { name: 'IMPORTAR LAS VÁLIDAS' }).click();
    await expect(page.getByTestId('total')).toHaveText('2 preguntas');
    await expect(page.getByTestId('pocas')).toContainText('Solo hay 2 preguntas válidas');
  });
});
