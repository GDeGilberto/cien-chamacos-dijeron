import type { Page } from '@playwright/test';
import { expect, type Juego } from './fixtures';
import { Staff } from './pantallas';

export const CLAVE = 'Clave12345';

/** Desde la portada: «Organizar un juego», crear la cuenta, escribir el código del correo y llegar a las pantallas del árbitro. */
export async function crearCuenta(juego: Juego, nombre: string, correo: string): Promise<Staff> {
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

/**
 * Abre «Invitar» y lee el código del presentador (la pantalla ya no ofrece «otro árbitro», R-SAL-15). El del árbitro,
 * que los tests usan para simular otro celular, se pide a la API de la sala con la sesión de la cuenta.
 */
export async function codigosDeInvitar(page: Page): Promise<{ presentador: string; arbitro: string }> {
  await page.getByRole('button', { name: 'INVITAR PRESENTADOR' }).click();
  await expect(page.getByRole('heading', { name: 'INVITA A TU EQUIPO' })).toBeVisible();
  const codigos = page.locator('.codigo');
  await expect(codigos).toHaveCount(1);
  await expect(page.getByText('Otro árbitro')).toHaveCount(0);
  const presentador = (await codigos.first().textContent()) ?? '';
  const arbitro = await page.evaluate(async () => {
    const r = await fetch('/api/cuentas/sala', { method: 'POST', credentials: 'same-origin' });
    return ((await r.json()) as { arbitro: string }).arbitro;
  });
  await page.getByRole('button', { name: '‹ Volver' }).click();
  return { presentador: presentador.trim(), arbitro };
}
