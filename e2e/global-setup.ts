import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { entornoConDotnet, RAIZ } from './support/rutas';

function correr(comando: string, args: string[], cwd: string) {
  // Una sola cadena con shell: en Windows `npm` es un .cmd y no se puede lanzar sin shell.
  const r = spawnSync([comando, ...args].join(' '), { cwd, env: entornoConDotnet(), stdio: 'inherit', shell: true });
  if (r.status !== 0) throw new Error(`Falló: ${comando} ${args.join(' ')} (código ${r.status})`);
}

/**
 * Arma el entorno una sola vez por corrida:
 * 1. compila la app Angular (`npm run build` en web/);
 * 2. publica la API (.NET) en una carpeta temporal;
 * 3. copia la web compilada al `wwwroot` de la API publicada.
 * `E2E_REUSAR_WEB=1` se salta el paso 1 si ya existe web/dist (útil al desarrollar las pruebas).
 */
export default async function globalSetup() {
  const base = mkdtempSync(join(tmpdir(), 'ccd-e2e-'));
  const web = resolve(RAIZ, 'web');
  const dist = join(web, 'dist', 'web', 'browser');

  if (process.env.E2E_REUSAR_WEB !== '1' || !existsSync(dist)) {
    if (!existsSync(join(web, 'node_modules'))) correr('npm', ['ci'], web);
    correr('npm', ['run', 'build'], web);
  }

  const pub = join(base, 'pub');
  correr('dotnet', ['publish', 'src/Api', '-c', 'Release', '-o', pub, '--nologo', '-v', 'q'], RAIZ);
  mkdirSync(join(pub, 'wwwroot'), { recursive: true });
  cpSync(dist, join(pub, 'wwwroot'), { recursive: true });

  process.env.E2E_BASE = base;
  return async () => {
    rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  };
}
