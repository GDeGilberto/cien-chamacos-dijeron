import { CLAVE, crearCuenta } from '../support/cuentas';
import { expect, test } from '../support/fixtures';

/**
 * Eliminar mi cuenta (R-ADM-28; Figma 22 · K1, K2, K3): una cuenta normal abre «Mi cuenta», pide eliminarla, se equivoca de contraseña y
 * luego la escribe bien. Al terminar sale el aviso «Cuenta eliminada» en «Entrar» y ya no puede entrar con esa cuenta.
 */
test.describe('E2E-NAV-34 Eliminar mi cuenta', () => {
  test.use({ opcionesServidor: { conCorreo: true } });

  test('E2E_NAV_34_una_cuenta_normal_se_elimina_con_su_contrasena_y_vuelve_a_entrar_con_el_aviso', async ({ juego }) => {
    const ana = await crearCuenta(juego, 'Ana', 'ana@correo.com');
    const page = ana.page;
    // K4: una cuenta sin rol ve «MI CUENTA» en la cabecera (no «ADMIN») y la abre directo.
    await expect(page.getByRole('button', { name: 'ADMIN' })).toHaveCount(0);
    await page.getByRole('button', { name: 'MI CUENTA' }).click();

    // K1: la zona está al fondo; una cuenta normal no tiene campo de rol.
    const modal = page.getByRole('dialog', { name: 'MI CUENTA' });
    await expect(modal).toBeVisible();
    await expect(modal.getByText('ROL', { exact: true })).toHaveCount(0);
    await modal.getByRole('button', { name: 'ELIMINAR MI CUENTA' }).click();

    // K2: con una contraseña equivocada no se borra nada.
    const confirma = page.getByRole('alertdialog', { name: '¿ELIMINAR TU CUENTA?' });
    await expect(confirma).toBeVisible();
    await confirma.getByLabel('TU CONTRASEÑA').fill('Otra12345');
    await confirma.getByRole('button', { name: 'ELIMINAR MI CUENTA' }).click();
    await expect(confirma.getByRole('alert')).toContainText('Esa no es tu contraseña.');
    expect((await page.request.get('/api/cuentas/yo')).status()).toBe(200);

    // Con la buena, se elimina; K3: «Entrar» con el aviso.
    await confirma.getByLabel('TU CONTRASEÑA').fill(CLAVE);
    await confirma.getByRole('button', { name: 'ELIMINAR MI CUENTA' }).click();
    await expect(page).toHaveURL(/\/entrar$/);
    await expect(page.getByRole('status')).toContainText('Cuenta eliminada');
    expect((await page.request.get('/api/cuentas/yo')).status()).toBe(401);

    // Ya no puede entrar con esa cuenta.
    await page.getByLabel('CORREO').fill('ana@correo.com');
    await page.getByLabel('CONTRASEÑA', { exact: true }).fill(CLAVE);
    await page.getByRole('button', { name: 'ENTRAR CON CORREO' }).click();
    await expect(page.getByRole('alert')).toContainText('El correo o la contraseña no coinciden.');
  });
});
