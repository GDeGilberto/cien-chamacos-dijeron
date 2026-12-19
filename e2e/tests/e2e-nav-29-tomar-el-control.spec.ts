import type { Page } from '@playwright/test';
import { codigosDeInvitar, crearCuenta } from '../support/cuentas';
import { expect, test, type Juego } from '../support/fixtures';
import { Staff } from '../support/pantallas';

/** R-SAL-14: el dueño de la cuenta toma el control de su sala sin pedir permiso al titular. */
test.describe('E2E-NAV-29 tomar el control (R-SAL-14)', () => {
  test.use({ opcionesServidor: { conCorreo: true, plazoDeEntradaSegundos: 60 } });
  // Cada prueba crea una cuenta, cede el lugar y pide de vuelta antes de lo que se prueba: con la carga de la suite tarda.
  test.setTimeout(120_000);

  /** Ana cede el árbitro a un invitado con el código. Después Ana pide de vuelta y queda esperando. */
  async function anaPideDeVuelta(juego: Juego): Promise<{ ana: Staff; invitado: Page }> {
    const ana = await crearCuenta(juego, 'Ana', 'ana@correo.com');
    await ana.crearPartida();
    const { arbitro } = await codigosDeInvitar(ana.page);
    const ctx = await juego.contexto();
    const invitado = await ctx.newPage();
    await invitado.goto(`/c/${arbitro}`);

    const aviso = ana.page.getByRole('alertdialog');
    await expect(aviso.getByRole('button', { name: 'DEJAR ENTRAR' })).toBeEnabled();
    await aviso.getByRole('button', { name: 'DEJAR ENTRAR' }).click();
    await expect(invitado.getByText('Los Tamaleros', { exact: true })).toBeVisible({ timeout: 20_000 });

    await expect(ana.page.getByRole('heading', { name: 'YA CEDISTE EL CONTROL' })).toBeVisible();
    // El servidor corta la conexión del que cedió ~300 ms después de avisarle; una persona no toca en ese instante.
    await ana.page.waitForTimeout(1500);
    await ana.page.getByRole('button', { name: 'PEDIR DE VUELTA' }).click();
    await expect(ana.page.getByRole('heading', { name: 'ESPERANDO AL ÁRBITRO' })).toBeVisible();
    return { ana, invitado };
  }

  test('E2E_NAV_29_el_dueno_toma_el_control_y_al_titular_le_sale_que_el_organizador_lo_tomo', async ({ juego }) => {
    const { ana, invitado } = await anaPideDeVuelta(juego);

    await ana.page.getByRole('button', { name: 'TOMAR EL CONTROL' }).click();
    const ventana = ana.page.getByRole('alertdialog');
    await expect(ventana).toContainText('¿TOMAR EL CONTROL?');
    await expect(ventana).toContainText('Esto desconecta al árbitro actual. No hace falta su permiso.');
    await ventana.getByRole('button', { name: 'TOMAR EL CONTROL' }).click();

    // Ana vuelve a las pantallas del árbitro sin esperar los 15 s; el invitado solo puede salir.
    await expect(ana.page.getByText('Los Tamaleros', { exact: true })).toBeVisible();
    await expect(ana.page.getByRole('heading', { name: 'ESPERANDO AL ÁRBITRO' })).toHaveCount(0);
    await expect(invitado.getByRole('heading', { name: 'EL ORGANIZADOR TOMÓ EL CONTROL' })).toBeVisible();
    await expect(invitado.getByText('Ya no eres el árbitro en este celular.')).toBeVisible();
    // La pantalla tapa el juego: lo único que se puede tocar es SALIR (no hay «pedir de vuelta»).
    const pantalla = invitado.getByRole('alert').filter({ hasText: 'EL ORGANIZADOR TOMÓ EL CONTROL' });
    await expect(pantalla.getByRole('button')).toHaveCount(1);
    await expect(pantalla.getByRole('button', { name: 'SALIR' })).toBeVisible();
  });

  test('E2E_NAV_29_cancelar_la_ventana_no_toma_nada_y_el_desplazado_que_recarga_sigue_sin_poder_volver', async ({ juego }) => {
    const { ana, invitado } = await anaPideDeVuelta(juego);

    await ana.page.getByRole('button', { name: 'TOMAR EL CONTROL' }).click();
    await ana.page.getByRole('alertdialog').getByRole('button', { name: 'CANCELAR' }).click();
    await expect(ana.page.getByRole('alertdialog')).toHaveCount(0);
    await expect(ana.page.getByRole('heading', { name: 'ESPERANDO AL ÁRBITRO' })).toBeVisible();
    await expect(invitado.getByRole('heading', { name: 'EL ORGANIZADOR TOMÓ EL CONTROL' })).toHaveCount(0);

    await ana.page.getByRole('button', { name: 'TOMAR EL CONTROL' }).click();
    await ana.page.getByRole('alertdialog').getByRole('button', { name: 'TOMAR EL CONTROL' }).click();
    await expect(invitado.getByRole('heading', { name: 'EL ORGANIZADOR TOMÓ EL CONTROL' })).toBeVisible();

    // El invitado recarga: sigue viendo lo mismo y no vuelve a molestar a Ana.
    await invitado.reload();
    await expect(invitado.getByRole('heading', { name: 'EL ORGANIZADOR TOMÓ EL CONTROL' })).toBeVisible();
    await expect(ana.page.getByRole('alertdialog')).toHaveCount(0);
  });

  test('E2E_NAV_29_un_invitado_con_codigo_que_espera_no_ve_el_boton_de_tomar_el_control', async ({ juego }) => {
    const ana = await crearCuenta(juego, 'Ana', 'ana@correo.com');
    await ana.crearPartida();
    const { arbitro } = await codigosDeInvitar(ana.page);
    const ctx = await juego.contexto();
    const invitado = await ctx.newPage();
    await invitado.goto(`/c/${arbitro}`);

    await expect(invitado.getByRole('heading', { name: 'ESPERANDO AL ÁRBITRO' })).toBeVisible();
    await expect(invitado.getByRole('button', { name: 'CANCELAR' })).toBeVisible();
    await expect(invitado.getByRole('button', { name: 'TOMAR EL CONTROL' })).toHaveCount(0);
  });
});
