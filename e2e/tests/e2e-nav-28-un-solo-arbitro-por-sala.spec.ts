import type { Page } from '@playwright/test';
import { codigosDeInvitar, crearCuenta } from '../support/cuentas';
import { expect, test, type Juego } from '../support/fixtures';
import { Staff } from '../support/pantallas';

/** R-SAL-13: un solo árbitro por sala. Quien llega con el código a un árbitro ya conectado pide entrar y el que está decide. */
test.describe('E2E-NAV-28 un solo árbitro por sala (R-SAL-13)', () => {
  test.use({ opcionesServidor: { conCorreo: true, plazoDeEntradaSegundos: 8 } });

  /** La organizadora ya está jugando como árbitro y otro celular llega con el código de árbitro de su sala. */
  async function conDosCelulares(juego: Juego): Promise<{ titular: Staff; nuevo: Page }> {
    const ana = await crearCuenta(juego, 'Ana', 'ana@correo.com');
    await ana.crearPartida();
    const { arbitro } = await codigosDeInvitar(ana.page);
    const ctx = await juego.contexto();
    const nuevo = await ctx.newPage();
    await nuevo.goto(`/c/${arbitro}`);
    return { titular: ana, nuevo };
  }

  test('E2E_NAV_28_el_que_llega_espera_y_al_titular_le_sale_el_aviso_con_no_permitir', async ({ juego }) => {
    const { titular, nuevo } = await conDosCelulares(juego);

    await expect(nuevo.getByRole('heading', { name: 'ESPERANDO AL ÁRBITRO' })).toBeVisible();
    const aviso = titular.page.getByRole('alertdialog');
    await expect(aviso).toContainText('¿DEJAR ENTRAR A OTRO CELULAR?');
    await expect(aviso.getByRole('button', { name: 'NO PERMITIR' })).toBeFocused();

    // Pasado el instante anti-toque, «No permitir»: el que llegó se queda fuera y el titular sigue jugando.
    await expect(aviso.getByRole('button', { name: 'NO PERMITIR' })).toBeEnabled();
    await aviso.getByRole('button', { name: 'NO PERMITIR' }).click();
    await expect(nuevo.getByRole('heading', { name: 'AHORITA NO TE LO PASAN' })).toBeVisible();
    await expect(titular.page.getByRole('alertdialog')).toHaveCount(0);
    await expect(titular.page.getByRole('heading', { name: 'YA CEDISTE EL CONTROL' })).toHaveCount(0);
  });

  test('E2E_NAV_28_si_el_titular_no_responde_entra_el_nuevo_y_al_titular_le_dicen_que_cedio_el_control', async ({ juego }) => {
    const { titular, nuevo } = await conDosCelulares(juego);

    await expect(titular.page.getByRole('heading', { name: 'YA CEDISTE EL CONTROL' })).toBeVisible({ timeout: 20_000 });
    await expect(nuevo.getByRole('heading', { name: 'ESPERANDO AL ÁRBITRO' })).toHaveCount(0);
    await expect(nuevo.getByText('Los Tamaleros', { exact: true })).toBeVisible();
  });

  test('E2E_NAV_28_dejar_entrar_pasa_el_control_al_nuevo', async ({ juego }) => {
    const { titular, nuevo } = await conDosCelulares(juego);

    const aviso = titular.page.getByRole('alertdialog');
    await expect(aviso.getByRole('button', { name: 'DEJAR ENTRAR' })).toBeEnabled();
    await aviso.getByRole('button', { name: 'DEJAR ENTRAR' }).click();

    await expect(nuevo.getByText('Los Tamaleros', { exact: true })).toBeVisible({ timeout: 20_000 });
    await expect(titular.page.getByRole('heading', { name: 'YA CEDISTE EL CONTROL' })).toBeVisible();
  });

  test('E2E_NAV_28_el_mismo_celular_que_recarga_entra_sin_preguntar', async ({ juego }) => {
    const ana = await crearCuenta(juego, 'Ana', 'ana@correo.com');
    await ana.crearPartida();

    await ana.page.reload();

    await expect(ana.page.getByText('Los Tamaleros', { exact: true })).toBeVisible();
    await expect(ana.page.getByRole('alertdialog')).toHaveCount(0);
    await expect(ana.page.getByRole('heading', { name: /ESPERANDO|YA CEDISTE/ })).toHaveCount(0);
  });
});
