import type { Page } from '@playwright/test';
import { expect, test, type Juego } from '../support/fixtures';
import { Presentador, Staff, type EquipoNuevo } from '../support/pantallas';

/** Dos personas organizan a la vez, cada una con su cuenta (ADR 0018, R-SAL-01, R-SAL-06): cada una ve y maneja solo lo suyo. */
const ALEBRIJES: EquipoNuevo = { nombre: 'Los Alebrijes', integrantes: ['Pedro', 'Rosa'] };
const MARIACHIS: EquipoNuevo = { nombre: 'Los Mariachis', integrantes: ['Tomás', 'Lola'] };
const CLAVE = 'Clave12345';

/** Desde la portada: «Organizar un juego», crear la cuenta, escribir el código del correo y llegar a las pantallas del árbitro. */
async function crearCuenta(juego: Juego, nombre: string, correo: string): Promise<Staff> {
  const ctx = await juego.contexto();
  const page = await ctx.newPage();
  const staff = new Staff(page, juego.servidor.url);
  await page.goto('/');
  await page.getByRole('link', { name: 'ORGANIZAR UN JUEGO' }).click();
  await expect(page.getByRole('heading', { name: 'ENTRA A TU CUENTA' })).toBeVisible();
  await page.getByRole('link', { name: /Crear cuenta/ }).click();
  await page.getByLabel('TU NOMBRE').fill(nombre);
  await page.getByLabel('CORREO').fill(correo);
  await page.getByLabel('CONTRASEÑA', { exact: true }).fill(CLAVE);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'CREAR CUENTA' }).click();
  await expect(page.getByRole('heading', { name: 'REVISA TU CORREO' })).toBeVisible();

  // El código llega por «correo» y, al escribir el sexto número, se confirma solo y se entra a la sala propia.
  await page.getByLabel('CÓDIGO').fill(await juego.servidor.correo!.codigoPara(correo));
  await expect(page.getByRole('heading', { name: 'NUEVA PARTIDA' })).toBeVisible();
  return staff;
}

/** Abre «Invitar» y lee los dos códigos de la sala. */
async function codigosDeInvitar(page: Page): Promise<{ presentador: string; arbitro: string }> {
  await page.getByRole('button', { name: 'INVITAR PRESENTADOR' }).click();
  await expect(page.getByRole('heading', { name: 'INVITA A TU EQUIPO' })).toBeVisible();
  const codigos = page.locator('.codigo');
  await expect(codigos).toHaveCount(2);
  const [presentador, arbitro] = await codigos.allTextContents();
  await page.getByRole('button', { name: '‹ Volver' }).click();
  return { presentador: presentador.trim(), arbitro: arbitro.trim() };
}

test.describe('E2E-NAV-27 dos salas con cuenta (ADR 0018, R-SAL-01, R-SAL-06)', () => {
  test.use({ opcionesServidor: { conCorreo: true } });

  test('E2E_NAV_27_dos_organizadores_a_la_vez_cada_uno_con_su_sala_sus_codigos_y_su_partida', async ({ juego }) => {
    const ana = await crearCuenta(juego, 'Ana', 'ana@correo.com');
    const beto = await crearCuenta(juego, 'Beto', 'beto@correo.com');

    // Cada quien crea su partida, al mismo tiempo, con equipos distintos.
    await ana.crearPartida(ALEBRIJES, MARIACHIS);
    await beto.crearPartida({ nombre: 'Los Tamaleros', integrantes: ['Luis'] }, { nombre: 'Las Pozoleras', integrantes: ['Carmen'] });
    await expect(ana.page.getByText('Los Alebrijes', { exact: true })).toBeVisible();
    await expect(beto.page.getByText('Los Tamaleros', { exact: true })).toBeVisible();
    expect(await ana.page.content()).not.toContain('Los Tamaleros');
    expect(await beto.page.content()).not.toContain('Los Alebrijes');
    expect(ana.comun.partidaId).not.toBe(beto.comun.partidaId);

    // Cada sala tiene sus propios códigos.
    const deAna = await codigosDeInvitar(ana.page);
    const deBeto = await codigosDeInvitar(beto.page);
    for (const c of [...Object.values(deAna), ...Object.values(deBeto)]) expect(c).toMatch(/^[A-Z0-9]{6}$/);
    expect(new Set([...Object.values(deAna), ...Object.values(deBeto)]).size).toBe(4);

    // Quien llega con el código de presentador de Ana ve la partida de Ana y nada de la de Beto.
    const ctx = await juego.contexto();
    const presentador = new Presentador(await ctx.newPage(), juego.servidor.url);
    await presentador.page.goto(`/c/${deAna.presentador}`);
    await expect.poll(() => presentador.vigia.comun?.a.nombre).toBe('Los Alebrijes');
    expect(presentador.comun.partidaId).toBe(ana.comun.partidaId);
    expect(await presentador.page.content()).not.toContain('Los Tamaleros');

    // Y quien llega con el de Beto, la de Beto.
    const ctx2 = await juego.contexto();
    const otro = new Presentador(await ctx2.newPage(), juego.servidor.url);
    await otro.page.goto(`/c/${deBeto.presentador}`);
    await expect.poll(() => otro.vigia.comun?.a.nombre).toBe('Los Tamaleros');
    expect(otro.comun.partidaId).toBe(beto.comun.partidaId);
  });

  test('E2E_NAV_27_al_volver_a_entrar_con_su_correo_la_cuenta_encuentra_su_misma_sala', async ({ juego }) => {
    const ana = await crearCuenta(juego, 'Ana', 'ana@correo.com');
    await ana.crearPartida(ALEBRIJES, MARIACHIS);
    const antes = await codigosDeInvitar(ana.page);

    // Otro aparato: entra con correo y contraseña y llega a la misma sala, con la misma partida y los mismos códigos.
    const ctx = await juego.contexto();
    const page = await ctx.newPage();
    const otro = new Staff(page, juego.servidor.url);
    await page.goto('/entrar');
    await page.getByLabel('CORREO').fill('ana@correo.com');
    await page.getByLabel('CONTRASEÑA', { exact: true }).fill(CLAVE);
    await page.getByRole('button', { name: 'ENTRAR CON CORREO' }).click();
    await expect(page.getByText('Los Alebrijes', { exact: true })).toBeVisible();
    expect(await codigosDeInvitar(page)).toEqual(antes);
    expect(otro.comun.partidaId).toBe(ana.comun.partidaId);
  });

  test('E2E_NAV_27_una_contrasena_que_no_cumple_la_regla_no_crea_la_cuenta', async ({ juego }) => {
    const ctx = await juego.contexto();
    const page = await ctx.newPage();
    await page.goto('/cuenta/crear');
    await page.getByLabel('TU NOMBRE').fill('Ana');
    await page.getByLabel('CORREO').fill('ana@correo.com');
    await page.getByLabel('CONTRASEÑA', { exact: true }).fill('sinmayuscula1');
    await expect(page.getByRole('listitem').filter({ hasText: 'Una mayúscula' })).not.toHaveClass(/cumple/);
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'CREAR CUENTA' }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'CREA TU CUENTA' })).toBeVisible();
    expect(juego.servidor.correo!.recibidos).toHaveLength(0);
  });

  test('E2E_NAV_27_sin_marcar_los_terminos_no_se_crea_la_cuenta_y_el_foco_va_a_la_casilla', async ({ juego }) => {
    const ctx = await juego.contexto();
    const page = await ctx.newPage();
    await page.goto('/cuenta/crear');
    await page.getByLabel('TU NOMBRE').fill('Ana');
    await page.getByLabel('CORREO').fill('ana@correo.com');
    await page.getByLabel('CONTRASEÑA', { exact: true }).fill('Clave12345');
    await page.getByRole('button', { name: 'CREAR CUENTA' }).click();
    await expect(page.getByText('Marca la casilla para crear tu cuenta.')).toBeVisible();
    await expect(page.getByRole('checkbox')).toBeFocused();
    expect(juego.servidor.correo!.recibidos).toHaveLength(0);
  });
});
