import { CON_SUPERADMIN, CONTRASENA_PROPIA, CORREO_SUPERADMIN, entrarComoSuperadmin } from '../support/admin';
import { CLAVE, crearCuenta } from '../support/cuentas';
import { expect, test } from '../support/fixtures';

/**
 * Administración de usuarios (R-ADM-10 a R-ADM-13; Figma 22 · J4 a J5d): el superadmin busca cuentas, da y quita el rol de admin,
 * cambia un correo con el código que llega al correo nuevo, elimina una cuenta y cambia su propio nombre desde «Mi cuenta».
 * Cada acción sensible pide su contraseña y el servidor decide en la siguiente petición.
 */
test.describe('E2E-NAV-31 Usuarios', () => {
  test.use({ opcionesServidor: CON_SUPERADMIN });

  test('E2E_NAV_31_buscar_dar_y_quitar_rol_cambiar_correo_y_eliminar_una_cuenta', async ({ juego }) => {
    const ana = await crearCuenta(juego, 'Ana', 'ana@correo.com');
    const ctxAna = ana.page.context();
    expect((await ana.page.request.get('/api/admin/acceso')).status()).toBe(403);

    // La temporal se cambia por la propia (por API, en otro contexto) y el superadmin entra por la pantalla como una persona.
    await entrarComoSuperadmin(juego, await juego.contexto());
    const ctx = await juego.contexto();
    const page = await ctx.newPage();
    await page.goto('/entrar');
    await page.getByLabel('CORREO').fill(CORREO_SUPERADMIN);
    await page.getByLabel('CONTRASEÑA', { exact: true }).fill(CONTRASENA_PROPIA);
    await page.getByRole('button', { name: 'ENTRAR CON CORREO' }).click();
    await expect(page.getByRole('heading', { name: 'NUEVA PARTIDA' })).toBeVisible();
    await page.getByRole('button', { name: 'ADMIN' }).click();
    await page.getByRole('dialog', { name: 'ADMINISTRACIÓN' }).getByRole('button', { name: /USUARIOS/ }).click();

    // J4: la lista con su buscador; la propia fila dice «(tú)».
    await expect(page.getByRole('heading', { name: 'USUARIOS' })).toBeVisible();
    await expect(page.getByTestId('resumen')).toHaveText('2 cuentas · toca una para editarla');
    await expect(page.locator('.fila')).toHaveCount(2);
    await expect(page.locator('.fila', { hasText: '(tú)' })).toContainText('SUPERADMIN');

    // J4b: sin resultados y limpiar la búsqueda.
    await page.getByRole('searchbox').fill('zzz');
    await expect(page.getByTestId('sin-resultados')).toBeVisible();
    await expect(page.getByTestId('resumen')).toHaveText('0 de 2 cuentas');
    await page.getByRole('button', { name: 'LIMPIAR BÚSQUEDA' }).click();
    await page.getByRole('searchbox').fill('ana@');
    await expect(page.locator('.fila')).toHaveCount(1);

    // J5: dar el rol de admin pide MI contraseña; con una equivocada no pasa nada.
    await page.locator('.fila', { hasText: 'Ana' }).click();
    const modal = page.getByRole('dialog', { name: 'EDITAR USUARIO' });
    await modal.getByRole('radio', { name: 'ADMIN' }).click();
    await modal.getByLabel('TU CONTRASEÑA', { exact: true }).fill('Equivocada1');
    await modal.getByRole('button', { name: 'GUARDAR' }).click();
    await expect(modal.getByRole('alert')).toHaveText('Esa no es tu contraseña.');
    expect((await ana.page.request.get('/api/admin/acceso')).status()).toBe(403);
    await modal.getByLabel('TU CONTRASEÑA', { exact: true }).fill(CONTRASENA_PROPIA);
    await modal.getByRole('button', { name: 'GUARDAR' }).click();
    await expect(modal).toHaveCount(0);
    await expect(page.locator('.fila', { hasText: 'Ana' })).toContainText('ADMIN');
    expect((await ana.page.request.get('/api/admin/acceso')).status()).toBe(204);

    // Quitarle el rol vale en su siguiente petición y le cierra la sesión.
    await page.locator('.fila', { hasText: 'Ana' }).click();
    await modal.getByRole('radio', { name: 'CUENTA' }).click();
    await modal.getByLabel('TU CONTRASEÑA', { exact: true }).fill(CONTRASENA_PROPIA);
    await modal.getByRole('button', { name: 'GUARDAR' }).click();
    await expect(modal).toHaveCount(0);
    expect((await ana.page.request.get('/api/admin/acceso')).status()).toBe(401); // sin rol, su sesión también se cerró (R-ADM-14)

    // J5 + J5d: cambiar el correo manda el código al correo NUEVO y vale al confirmarlo.
    await page.locator('.fila', { hasText: 'Ana' }).click();
    await modal.getByLabel('CORREO', { exact: true }).fill('ana.nueva@correo.com');
    await modal.getByLabel('TU CONTRASEÑA', { exact: true }).fill(CONTRASENA_PROPIA);
    await modal.getByRole('button', { name: 'GUARDAR' }).click();
    const confirma = page.getByRole('dialog', { name: 'CONFIRMA EL CORREO' });
    await expect(confirma).toContainText('ana.nueva@correo.com');
    await confirma.getByLabel('Código de 6 números').fill('000000');
    await confirma.getByRole('button', { name: 'CONFIRMAR' }).click();
    await expect(confirma.getByRole('alert')).toHaveText('Código incorrecto o vencido.');
    await confirma.getByLabel('Código de 6 números').fill(await juego.servidor.correo!.codigoPara('ana.nueva@correo.com'));
    await confirma.getByRole('button', { name: 'CONFIRMAR' }).click();
    await expect(confirma).toHaveCount(0);
    await page.getByRole('searchbox').fill('ana.nueva');
    await expect(page.locator('.fila', { hasText: 'ana.nueva@correo.com' })).toBeVisible();
    expect((await ctxAna.request.post('/api/cuentas/entrar', { data: { correo: 'ana@correo.com', contrasena: CLAVE } })).status()).toBe(401);
    expect((await ctxAna.request.post('/api/cuentas/entrar', { data: { correo: 'ana.nueva@correo.com', contrasena: CLAVE } })).status()).toBe(204);

    // J5c: eliminar pide confirmar con mi contraseña; su cuenta y su sesión dejan de existir.
    await page.locator('.fila', { hasText: 'Ana' }).click();
    await modal.getByRole('button', { name: 'ELIMINAR CUENTA' }).click();
    const eliminar = page.getByRole('alertdialog', { name: '¿ELIMINAR A ANA?' });
    await eliminar.getByLabel('TU CONTRASEÑA', { exact: true }).fill(CONTRASENA_PROPIA);
    await eliminar.getByRole('button', { name: 'ELIMINAR', exact: true }).click();
    await expect(eliminar).toHaveCount(0);
    await page.getByRole('searchbox').fill('');
    await expect(page.locator('.fila')).toHaveCount(1);
    await expect(page.locator('.fila', { hasText: 'Ana' })).toHaveCount(0);
    expect((await ctxAna.request.post('/api/cuentas/entrar', { data: { correo: 'ana.nueva@correo.com', contrasena: CLAVE } })).status()).toBe(401);
  });

  test('E2E_NAV_31_mi_cuenta_cambia_el_nombre_y_pide_la_contrasena_actual_para_la_nueva', async ({ juego }) => {
    const ctx = await juego.contexto();
    await entrarComoSuperadmin(juego, ctx);
    const page = await ctx.newPage();
    await page.goto('/admin/cuenta');

    const modal = page.getByRole('dialog', { name: 'MI CUENTA' });
    await expect(modal).toBeVisible();
    await expect(modal.locator('.chip')).toHaveText('SUPERADMIN');
    await modal.getByLabel('NOMBRE', { exact: true }).fill('Gilberto');
    await modal.getByLabel('CONTRASEÑA', { exact: true }).fill('Nueva2027x');
    await modal.getByRole('button', { name: 'GUARDAR' }).click();
    await expect(modal.getByRole('alert')).toHaveText('Escribe tu contraseña para guardar.');
    await modal.getByLabel('CONTRASEÑA ACTUAL').fill(CONTRASENA_PROPIA);
    await modal.getByRole('button', { name: 'GUARDAR' }).click();
    await expect(modal).toHaveCount(0);
    await expect(page.locator('.fila', { hasText: '(tú)' })).toContainText('Gilberto');

    // La sesión de este navegador sigue valiendo y la contraseña nueva ya es la que entra.
    expect((await ctx.request.get('/api/admin/acceso')).status()).toBe(204);
    const otro = await juego.contexto();
    expect((await otro.request.post('/api/cuentas/entrar', { data: { correo: 'dueno@correo.com', contrasena: CONTRASENA_PROPIA } })).status()).toBe(401);
    expect((await otro.request.post('/api/cuentas/entrar', { data: { correo: 'dueno@correo.com', contrasena: 'Nueva2027x' } })).status()).toBe(204);
  });

  test('E2E_NAV_31_quien_no_es_admin_o_no_tiene_sesion_vuelve_a_la_portada_y_el_servidor_lo_rechaza', async ({ juego }) => {
    const anonimo = await (await juego.contexto()).newPage();
    await anonimo.goto('/admin/usuarios');
    await expect(anonimo).toHaveURL(/\/$/);

    const ana = await crearCuenta(juego, 'Ana', 'ana@correo.com');
    await ana.page.goto('/admin/usuarios');
    await expect(ana.page).toHaveURL(/\/$/);
    expect((await ana.page.request.get('/api/admin/usuarios')).status()).toBe(403);
    expect((await anonimo.request.get('/api/admin/usuarios')).status()).toBe(401);
  });
});
