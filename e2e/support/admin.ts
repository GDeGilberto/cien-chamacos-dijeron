import type { BrowserContext, Page } from '@playwright/test';
import { expect, type Juego } from './fixtures';

export const CORREO_SUPERADMIN = 'dueno@correo.com';
export const CONTRASENA_PROPIA = 'MiClave2027';

/** Opciones del servidor para las pruebas que necesitan un superadmin (R-ADM-02): llega su temporal al Brevo de mentiras. */
export const CON_SUPERADMIN = { superadmin: CORREO_SUPERADMIN };

/** Entra como superadmin igual que una persona: con la temporal que llegó por correo la cambia por una propia (la API deja la cookie en `ctx`). */
export async function entrarComoSuperadmin(juego: Juego, ctx: BrowserContext): Promise<void> {
  const temporal = await juego.servidor.correo!.temporalPara(CORREO_SUPERADMIN);
  const r = await ctx.request.post('/api/cuentas/contrasena-temporal', { data: { correo: CORREO_SUPERADMIN, temporal, nueva: CONTRASENA_PROPIA } });
  expect(r.status()).toBe(204);
}

/** Abre /staff/preguntas con la sesión de superadmin. */
export async function abrirPreguntasComoAdmin(juego: Juego, ctx: BrowserContext): Promise<Page> {
  await entrarComoSuperadmin(juego, ctx);
  const page = await ctx.newPage();
  await page.addInitScript(() => sessionStorage.setItem('cc_sesion_Staff', '1'));
  await page.goto('/staff/preguntas');
  return page;
}
