import type { Page } from '@playwright/test';
import { CON_SUPERADMIN, CONTRASENA_PROPIA, CORREO_SUPERADMIN } from '../support/admin';
import { codigosDeInvitar, CLAVE, crearCuenta } from '../support/cuentas';
import { expect, test, type Juego } from '../support/fixtures';
import { Staff } from '../support/pantallas';

/**
 * Sesiones activas del admin (R-ADM-20 a R-ADM-26; Figma 22 · J7 a J9): la lista de salas en línea, mirar como espectador,
 * tomar el control de otra sala y cerrarla pidiendo la contraseña.
 */
test.describe('E2E-NAV-32 Sesiones activas', () => {
  test.use({ opcionesServidor: CON_SUPERADMIN });
  test.setTimeout(150_000);

  /** El superadmin entra como una persona (temporal por correo, luego su contraseña) y queda en su propia sala. */
  async function adminEnSuSala(juego: Juego): Promise<Page> {
    const ctx = await juego.contexto();
    const page = await ctx.newPage();
    const temporal = await juego.servidor.correo!.temporalPara(CORREO_SUPERADMIN);
    await page.goto('/entrar');
    await page.getByLabel('CORREO').fill(CORREO_SUPERADMIN);
    await page.getByLabel('CONTRASEÑA', { exact: true }).fill(temporal);
    await page.getByRole('button', { name: 'ENTRAR CON CORREO' }).click();
    await expect(page.getByRole('heading', { name: 'CAMBIA TU CONTRASEÑA' })).toBeVisible();
    await page.getByLabel('NUEVA CONTRASEÑA').fill(CONTRASENA_PROPIA);
    await page.getByLabel('REPITE LA CONTRASEÑA').fill(CONTRASENA_PROPIA);
    await page.getByRole('button', { name: 'GUARDAR Y ENTRAR' }).click();
    await expect(page.getByRole('heading', { name: 'NUEVA PARTIDA' })).toBeVisible();
    return page;
  }

  /** Un segundo celular del admin sigue como árbitro de su sala: así su sala cuenta como «en línea» (la pantalla de Sesiones no lo es). */
  async function suSalaEnLinea(juego: Juego, admin: Page): Promise<void> {
    const celular = await admin.context().newPage();
    await celular.addInitScript(() => {
      sessionStorage.setItem('cc_sesion_Staff', '1');
      sessionStorage.setItem('cc_sesion_dueno', '1');
    });
    await celular.goto('/staff');
    // Mientras no haya partida el celular no se conecta al hub: se arma una para que la sala quede en línea.
    await new Staff(celular, juego.servidor.url).crearPartida();
  }

  async function abrirSesiones(page: Page): Promise<void> {
    await page.getByRole('button', { name: 'ADMIN' }).click();
    await page.getByRole('dialog', { name: 'ADMINISTRACIÓN' }).getByRole('button', { name: /SESIONES ACTIVAS/ }).click();
    await expect(page.getByRole('heading', { name: 'SESIONES ACTIVAS' })).toBeVisible();
  }

  /** Ana tiene su sala abierta con una partida armada. */
  async function anaConPartida(juego: Juego): Promise<Staff> {
    const ana = await crearCuenta(juego, 'Ana', 'ana@correo.com');
    await ana.crearPartida();
    return ana;
  }

  test('E2E_NAV_32_la_lista_muestra_las_salas_en_linea_con_tu_sala_primero_y_el_buscador_filtra_sin_revelar_codigos', async ({ juego }) => {
    const ana = await anaConPartida(juego);
    const codigos = await codigosDeInvitar(ana.page);
    const admin = await adminEnSuSala(juego);
    await suSalaEnLinea(juego, admin);
    await abrirSesiones(admin);

    const tarjetas = admin.locator('.tarjeta');
    await expect(tarjetas).toHaveCount(2);
    await expect(tarjetas.first()).toContainText('Tu sala');
    await expect(tarjetas.nth(1)).toContainText('Sala de Ana');

    await admin.getByRole('searchbox').fill('zzz');
    await expect(admin.getByText('NADA COINCIDE')).toBeVisible();
    await admin.getByRole('searchbox').fill('ana');
    await expect(tarjetas).toHaveCount(1);

    // La lista no revela códigos de invitación ni correos.
    const texto = (await admin.locator('body').innerText()) + JSON.stringify(await (await admin.request.get('/api/admin/sesiones')).json());
    expect(texto).not.toContain(codigos.arbitro);
    expect(texto).not.toContain(codigos.presentador);
  });

  test('E2E_NAV_32_el_admin_mira_la_sala_como_espectador_sin_poder_tocar_nada', async ({ juego }) => {
    await anaConPartida(juego);
    const admin = await adminEnSuSala(juego);
    await abrirSesiones(admin);
    await admin.getByRole('button', { name: 'Ver Sala de Ana' }).click();
    const detalle = admin.getByRole('dialog');
    await expect(detalle).toContainText('Conectado');
    await detalle.getByRole('button', { name: 'VER COMO ESPECTADOR' }).click();

    await expect(admin.getByText('ESPECTADOR · SOLO MIRANDO')).toBeVisible();
    await expect(admin.getByText('Los Tamaleros').first()).toBeVisible();
    await admin.getByRole('tab', { name: 'ÁRBITRO' }).click();
    await expect(admin.getByRole('tab', { name: 'ÁRBITRO', selected: true })).toBeVisible();
    // Solo se puede mirar: ningún botón de comando del árbitro.
    await expect(admin.getByRole('button', { name: /EMPEZAR|REVELAR|MARCAR/ })).toHaveCount(0);
    await admin.getByRole('button', { name: 'VOLVER A SESIONES' }).click();
    await expect(admin.getByRole('heading', { name: 'SESIONES ACTIVAS' })).toBeVisible();
  });

  test('E2E_NAV_32_el_admin_toma_el_control_de_otra_sala_y_al_titular_le_sale_que_el_organizador_lo_tomo', async ({ juego }) => {
    const ana = await anaConPartida(juego);
    const admin = await adminEnSuSala(juego);
    await suSalaEnLinea(juego, admin);
    await abrirSesiones(admin);
    await admin.getByRole('button', { name: 'Ver Sala de Ana' }).click();
    await admin.getByRole('dialog').getByRole('button', { name: 'TOMAR', exact: true }).first().click();

    const ventana = admin.getByRole('alertdialog');
    await expect(ventana).toContainText('¿TOMAR EL ÁRBITRO DE ANA?');
    // Está en su propia sala, con el árbitro conectado: la ventana lo avisa.
    await expect(ventana).toContainText('Estás jugando en tu sala');
    await ventana.getByRole('button', { name: 'TOMAR EL CONTROL' }).click();

    await expect(admin.getByText('Los Tamaleros', { exact: true })).toBeVisible({ timeout: 20_000 });
    await expect(ana.page.getByRole('heading', { name: 'EL ORGANIZADOR TOMÓ EL CONTROL' })).toBeVisible();
  });

  test('E2E_NAV_32_cerrar_la_sala_pide_la_contrasena_y_desconecta_al_dueno', async ({ juego }) => {
    const ana = await anaConPartida(juego);
    const admin = await adminEnSuSala(juego);
    await suSalaEnLinea(juego, admin);
    await abrirSesiones(admin);
    await admin.getByRole('button', { name: 'Ver Sala de Ana' }).click();
    await admin.getByRole('dialog').getByRole('button', { name: 'CERRAR SALA', exact: true }).click();

    const ventana = admin.getByRole('alertdialog');
    await expect(ventana).toContainText('¿CERRAR LA SALA DE ANA?');
    await expect(ventana).toContainText('celular');
    const cerrar = ventana.getByRole('button', { name: 'CERRAR SALA', exact: true });
    await expect(cerrar).toBeDisabled();

    await ventana.locator('input[type=password]').fill('ContrasenaEquivocada1');
    await cerrar.click();
    await expect(ventana.getByText('La contraseña no es correcta.')).toBeVisible();

    await ventana.locator('input[type=password]').fill(CONTRASENA_PROPIA);
    await cerrar.click();
    await expect(admin.getByRole('alertdialog')).toHaveCount(0);
    await expect(admin.locator('.tarjeta')).toHaveCount(1);
    await expect(admin.locator('.tarjeta').first()).toContainText('Tu sala');
    // Ana ya no tiene sala abierta: su sesión se cortó.
    await expect(ana.page.getByRole('heading', { name: 'NUEVA PARTIDA' })).toHaveCount(0, { timeout: 20_000 });
  });

  test('E2E_NAV_32_una_cuenta_sin_rol_o_sin_sesion_no_llega_a_las_sesiones_activas', async ({ juego }) => {
    const ana = await crearCuenta(juego, 'Ana', 'ana@correo.com');
    expect((await ana.page.request.get('/api/admin/sesiones')).status()).toBe(403);
    expect((await ana.page.request.post('/api/admin/sesiones/casa/cerrar', { data: { contrasena: CLAVE } })).status()).toBe(403);

    await ana.page.goto('/admin/sesiones');
    await expect(ana.page).toHaveURL(/\/$/);

    const anonimo = await (await juego.contexto()).newPage();
    expect((await anonimo.request.get('/api/admin/sesiones')).status()).toBe(401);
    await anonimo.goto('/admin/sesiones');
    await expect(anonimo).toHaveURL(/\/$/);
  });
});
