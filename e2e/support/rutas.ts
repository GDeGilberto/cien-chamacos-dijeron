import { existsSync } from 'node:fs';
import { delimiter, resolve } from 'node:path';

export const RAIZ = resolve(__dirname, '..', '..');
export const CSV_EJEMPLO = resolve(RAIZ, 'deploy', 'preguntas-ejemplo.csv');

/** PIN de prueba (no son los de desarrollo). */
export const PIN_STAFF = '4242';
export const PIN_PRESENTADOR = '2468';
export const OPS_CLAVE = 'clave-e2e';

/** Carpeta temporal de esta corrida; la crea `global-setup.ts` y la hereda cada worker por el entorno. */
export const baseTemporal = () => {
  const base = process.env.E2E_BASE;
  if (!base) throw new Error('Falta E2E_BASE: ¿corrió el globalSetup?');
  return base;
};

/** El PATH con la carpeta de .NET del usuario (instalación con dotnet-install) por delante, si existe. */
export function entornoConDotnet(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, DOTNET_NOLOGO: '1', DOTNET_CLI_TELEMETRY_OPTOUT: '1', ...extra };
  const local = process.env.LOCALAPPDATA ? resolve(process.env.LOCALAPPDATA, 'Microsoft', 'dotnet') : null;
  if (local && existsSync(local)) {
    const clave = Object.keys(env).find((k) => k.toLowerCase() === 'path') ?? 'PATH';
    env[clave] = `${local}${delimiter}${env[clave] ?? ''}`;
  }
  return env;
}
