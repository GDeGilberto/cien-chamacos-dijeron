import { defineConfig } from '@playwright/test';

/**
 * E2E del juego con el servidor REAL (.NET + SQLite + SignalR) y las pantallas Angular reales.
 * - `global-setup.ts` compila la web, publica la API y arma una carpeta temporal.
 * - Cada prueba arranca su propio servidor (puerto libre, base nueva): son independientes entre sí.
 * - Localmente usa el Chrome instalado (`channel: "chrome"`), igual que `web/scripts/capturas.mjs`.
 *   En CI se instala con `npx playwright install --with-deps chromium` y se usa `E2E_NAVEGADOR=chromium`.
 */
const enCI = !!process.env.CI;
const canal = (process.env.E2E_NAVEGADOR ?? (enCI ? 'chromium' : 'chrome')) === 'chrome' ? 'chrome' : undefined;

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  globalSetup: './global-setup.ts',
  fullyParallel: false,
  workers: 1,
  forbidOnly: enCI,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: enCI
    ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]]
    : [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  outputDir: 'test-results',
  use: {
    channel: canal,
    headless: true,
    locale: 'es-MX',
    reducedMotion: 'reduce',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    viewport: { width: 390, height: 844 },
  },
});
