// Capturas de las pantallas con el simulador (?demo=1&escena=...). Uso: node scripts/capturas.mjs [url-base] [carpeta]
// Necesita `ng serve` corriendo. Usa el Chrome instalado (channel "chrome").
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const base = process.argv[2] ?? 'http://localhost:4200';
const salida = process.argv[3] ?? 'capturas';
mkdirSync(salida, { recursive: true });

const TABLERO = ['sin-partida', 'bienvenida', 'reglas', 'cara', 'responde', 'rival', 'ronda', 'x', 'robo', 'fin', 'reparto', 'desempate', 'desempate-cara', 'ganador', 'pausa', 'pausa-sistema', 'elige-control'];
const STAFF = ['sin-partida', 'bienvenida', 'reglas', 'cara', 'responde', 'rival', 'control', 'ronda', 'x', 'aviso', 'robo', 'fin', 'reparto', 'desempate', 'sorteo', 'elige-control', 'ganador', 'pausa'];
const PRESENTADOR = ['bienvenida', 'cara', 'responde', 'ronda', 'robo', 'fin', 'pausa'];

const navegador = await chromium.launch({ channel: 'chrome' });
async function capturar(ruta, escenas, viewport, esperaMs = 900) {
  for (const escena of escenas) {
    const ctx = await navegador.newContext({ viewport, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    await ctx.addInitScript(() => {
      sessionStorage.setItem('cc_sesion_Staff', '1');
      sessionStorage.setItem('cc_sesion_Presentador', '1');
    });
    const p = await ctx.newPage();
    await p.goto(`${base}/${ruta}?demo=1&escena=${escena}`);
    await p.waitForTimeout(esperaMs);
    await p.screenshot({ path: `${salida}/${ruta}-${escena}.png`, fullPage: ruta !== 'tablero' });
    await ctx.close();
  }
}
await capturar('tablero', TABLERO, { width: 1920, height: 1080 }, 1500);
await capturar('staff', STAFF, { width: 390, height: 844 });
await capturar('presentador', PRESENTADOR, { width: 390, height: 844 });
await navegador.close();
