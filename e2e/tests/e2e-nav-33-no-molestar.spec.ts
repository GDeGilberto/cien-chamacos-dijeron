import type { Page } from '@playwright/test';
import { codigosDeInvitar, crearCuenta } from '../support/cuentas';
import { expect, test, type Juego } from '../support/fixtures';
import { Staff } from '../support/pantallas';

/** R-SAL-16: «No molestar 10 min». Con el interruptor de «Más acciones» activo, quien llega a pedir el árbitro ve que no lo atienden y al titular no le sale ningún aviso. */
test.describe('E2E-NAV-33 no molestar (R-SAL-16)', () => {
  test.use({ opcionesServidor: { conCorreo: true, plazoDeEntradaSegundos: 8 } });

  async function conTitular(juego: Juego): Promise<{ titular: Staff; arbitro: string }> {
    const ana = await crearCuenta(juego, 'Ana', 'ana@correo.com');
    await ana.crearPartida();
    const { arbitro } = await codigosDeInvitar(ana.page);
    return { titular: ana, arbitro };
  }

  async function celularNuevo(juego: Juego, codigo: string): Promise<Page> {
    const ctx = await juego.contexto();
    const nuevo = await ctx.newPage();
    await nuevo.goto(`/c/${codigo}`);
    return nuevo;
  }

  test('E2E_NAV_33_con_no_molestar_el_que_llega_ve_que_no_atienden_y_el_titular_no_recibe_aviso', async ({ juego }) => {
    const { titular, arbitro } = await conTitular(juego);
    await titular.masAcciones();
    const hoja = titular.page.getByRole('dialog', { name: 'MÁS ACCIONES' });
    await expect(hoja).toContainText(/avisos/i);
    await hoja.getByRole('switch', { name: /No molestar 10 min/ }).click();
    await expect(hoja.getByRole('switch', { name: /No molestar 10 min/ })).toHaveAttribute('aria-checked', 'true');
    await hoja.getByRole('button', { name: 'CERRAR' }).click();
    await expect(titular.page.locator('header.estado')).toContainText('NO MOLESTAR');

    const nuevo = await celularNuevo(juego, arbitro);

    await expect(nuevo.getByRole('heading', { name: 'AHORITA NO ATIENDE' })).toBeVisible();
    await expect(nuevo.getByRole('button', { name: /PEDIR OTRA VEZ/ })).toBeDisabled();
    await expect(titular.page.getByRole('alertdialog')).toHaveCount(0);
  });

  test('E2E_NAV_33_el_enlace_del_aviso_activa_no_molestar_y_contesta_que_no', async ({ juego }) => {
    const { titular, arbitro } = await conTitular(juego);
    const nuevo = await celularNuevo(juego, arbitro);
    const aviso = titular.page.getByRole('alertdialog');
    await expect(aviso).toContainText('¿DEJAR ENTRAR A OTRO CELULAR?');

    const enlace = aviso.getByRole('button', { name: 'No molestar 10 min' });
    await expect(enlace).toBeEnabled();
    await enlace.click();

    await expect(nuevo.getByRole('heading', { name: 'AHORITA NO TE LO PASAN' })).toBeVisible();
    await expect(titular.page.locator('header.estado')).toContainText('NO MOLESTAR');
    // Un tercer celular ya ni siquiera molesta al titular.
    const tercero = await celularNuevo(juego, arbitro);
    await expect(tercero.getByRole('heading', { name: 'AHORITA NO ATIENDE' })).toBeVisible();
    await expect(titular.page.getByRole('alertdialog')).toHaveCount(0);
  });
});
