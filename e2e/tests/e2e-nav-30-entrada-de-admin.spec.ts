import { CON_SUPERADMIN, CONTRASENA_PROPIA, CORREO_SUPERADMIN } from '../support/admin';
import { crearCuenta } from '../support/cuentas';
import { expect, test } from '../support/fixtures';
import { PIN_STAFF } from '../support/rutas';

/**
 * Entrada del superadmin y menú de administración (R-ADM-01 a R-ADM-03; Figma 22 · J2 y J3): la contraseña temporal llega por
 * correo, se cambia por una propia, el botón ADMIN abre el menú y las preguntas solo se ven con rol.
 */
test.describe('E2E-NAV-30 Entrada de admin', () => {
  test.use({ opcionesServidor: CON_SUPERADMIN });

  test('E2E_NAV_30_el_superadmin_cambia_su_temporal_entra_y_llega_a_las_preguntas_desde_el_menu', async ({ juego }) => {
    const ctx = await juego.contexto();
    const page = await ctx.newPage();
    const temporal = await juego.servidor.correo!.temporalPara(CORREO_SUPERADMIN);

    await page.goto('/entrar');
    await page.getByLabel('CORREO').fill(CORREO_SUPERADMIN);
    await page.getByLabel('CONTRASEÑA', { exact: true }).fill(temporal);
    await page.getByRole('button', { name: 'ENTRAR CON CORREO' }).click();

    // Con la temporal no hay sesión: solo se puede elegir una propia.
    await expect(page.getByRole('heading', { name: 'CAMBIA TU CONTRASEÑA' })).toBeVisible();
    expect((await ctx.request.get('/api/admin/acceso')).status()).toBe(401);
    await page.getByLabel('NUEVA CONTRASEÑA').fill(CONTRASENA_PROPIA);
    await page.getByLabel('REPITE LA CONTRASEÑA').fill(CONTRASENA_PROPIA);
    await page.getByRole('button', { name: 'GUARDAR Y ENTRAR' }).click();

    // Entra a su sala como cualquier cuenta y, como es admin, ve el botón ADMIN.
    await expect(page.getByRole('heading', { name: 'NUEVA PARTIDA' })).toBeVisible();
    await page.getByRole('button', { name: 'ADMIN' }).click();
    const menu = page.getByRole('dialog', { name: 'ADMINISTRACIÓN' });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('button', { name: /USUARIOS/ })).toBeDisabled();
    await menu.getByRole('button', { name: /PREGUNTAS/ }).click();
    await expect(page.getByRole('heading', { name: 'PREGUNTAS', exact: true })).toBeVisible();
    await expect(page.getByTestId('total')).toHaveText('12 preguntas');

    // La temporal ya no sirve y la contraseña propia sí.
    const otra = await (await juego.contexto()).newPage();
    expect((await otra.request.post('/api/cuentas/entrar', { data: { correo: CORREO_SUPERADMIN, contrasena: temporal } })).status()).toBe(401);
    expect((await otra.request.post('/api/cuentas/entrar', { data: { correo: CORREO_SUPERADMIN, contrasena: CONTRASENA_PROPIA } })).status()).toBe(204);
  });

  test('E2E_NAV_30_una_cuenta_sin_rol_no_ve_el_boton_y_si_fuerza_la_url_vuelve_a_la_portada', async ({ juego }) => {
    const staff = await crearCuenta(juego, 'Ana', 'ana@correo.com');
    await expect(staff.page.getByRole('heading', { name: 'NUEVA PARTIDA' })).toBeVisible();
    await expect(staff.page.getByRole('button', { name: 'ADMIN' })).toHaveCount(0);
    expect((await staff.page.request.get('/api/admin/acceso')).status()).toBe(403);

    await staff.page.goto('/staff/preguntas');
    await expect(staff.page).toHaveURL(/\/$/);
    await expect(staff.page.getByRole('link', { name: 'ORGANIZAR UN JUEGO' })).toBeVisible();
  });

  test('E2E_NAV_30_quien_entra_con_el_pin_o_sin_sesion_tampoco_llega_a_las_preguntas', async ({ juego }) => {
    const anonimo = await (await juego.contexto()).newPage();
    await anonimo.goto('/staff/preguntas');
    await expect(anonimo).toHaveURL(/\/$/);

    const ctx = await juego.contexto();
    expect((await ctx.request.post('/api/sesion', { data: { rol: 'Staff', pin: PIN_STAFF } })).status()).toBe(204);
    const conPin = await ctx.newPage();
    await conPin.addInitScript(() => sessionStorage.setItem('cc_sesion_Staff', '1'));
    await conPin.goto('/staff/preguntas');
    await expect(conPin).toHaveURL(/\/$/);
    expect((await conPin.request.get('/api/preguntas')).status()).toBe(403);
  });
});
