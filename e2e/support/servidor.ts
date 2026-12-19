import { ChildProcess, spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { CorreoFalso } from './correo';
import { baseTemporal, CSV_EJEMPLO, entornoConDotnet, OPS_CLAVE, PIN_PRESENTADOR, PIN_STAFF } from './rutas';

export interface OpcionesServidor {
  /** CSV de preguntas. Por defecto, `deploy/preguntas-ejemplo.csv`. */
  csv?: string;
  /** Contenido de un CSV propio (reemplaza a `csv`). */
  csvTexto?: string;
  graciaStaffSegundos?: number;
  /** Segundos que tiene el árbitro o presentador para dejar entrar a otro celular antes de que entre solo (R-SAL-13). */
  plazoDeEntradaSegundos?: number;
  /** Con un Brevo de mentiras: se pueden crear cuentas y leer el código que llegaría al correo. */
  conCorreo?: boolean;
  /** Correo del superadmin (Juego__CorreoSuperadmin): al arrancar llega a ese correo su contraseña temporal. Pone `conCorreo`. */
  superadmin?: string;
}

async function puertoLibre(): Promise<number> {
  return new Promise((ok, mal) => {
    const s = createServer();
    s.once('error', mal);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number };
      s.close(() => ok(port));
    });
  });
}

/**
 * Un servidor real del juego: la API publicada, con base SQLite y llaves de Data Protection en una carpeta
 * temporal propia, PINs de prueba y el CSV de ejemplo. `reiniciar()` mata el proceso y lo vuelve a lanzar
 * con la misma base (como un reinicio del contenedor).
 */
export class Servidor {
  private proceso: ChildProcess | null = null;
  private registro = '';
  private constructor(
    readonly dir: string,
    readonly puerto: number,
    private readonly opciones: OpcionesServidor,
  ) {}

  /** El Brevo de mentiras, si la prueba pidió `conCorreo`. */
  correo?: CorreoFalso;

  get url() {
    return `http://127.0.0.1:${this.puerto}`;
  }

  /** El texto del CSV propio, si la prueba pidio uno. */
  get csvTexto() {
    return this.opciones.csvTexto;
  }

  get log() {
    return this.registro;
  }

  static async crear(opciones: OpcionesServidor = {}): Promise<Servidor> {
    const dir = mkdtempSync(join(baseTemporal(), 'srv-'));
    mkdirSync(join(dir, 'llaves'));
    mkdirSync(join(dir, 'respaldos'));
    if (opciones.csvTexto !== undefined) writeFileSync(join(dir, 'preguntas.csv'), opciones.csvTexto, 'utf8');
    else copyFileSync(opciones.csv ?? CSV_EJEMPLO, join(dir, 'preguntas.csv'));
    const s = new Servidor(dir, await puertoLibre(), opciones);
    if (opciones.conCorreo || opciones.superadmin) s.correo = await CorreoFalso.crear();
    await s.iniciar();
    return s;
  }

  /** Arranca el proceso y espera a que /salud responda. */
  async iniciar(): Promise<void> {
    const pub = join(baseTemporal(), 'pub');
    const sql = join(this.dir, 'juego.db').replaceAll('\\', '/');
    const env = entornoConDotnet({
      ASPNETCORE_URLS: this.url,
      ASPNETCORE_ENVIRONMENT: 'Production',
      ConnectionStrings__Juego: `Data Source=${sql}`,
      Juego__PinStaff: PIN_STAFF,
      Juego__PinPresentador: PIN_PRESENTADOR,
      Juego__OpsClave: OPS_CLAVE,
      Juego__PreguntasCsv: join(this.dir, 'preguntas.csv'),
      Juego__CarpetaRespaldos: join(this.dir, 'respaldos'),
      Juego__CarpetaLlaves: join(this.dir, 'llaves'),
      Juego__MigrarAlArrancar: 'true',
      Juego__GraciaStaffSegundos: String(this.opciones.graciaStaffSegundos ?? 10),
      Juego__PlazoDeEntradaSegundos: String(this.opciones.plazoDeEntradaSegundos ?? 15),
      ...(this.correo ? { Juego__BrevoApiKey: 'e2e', Juego__CorreoRemitente: 'e2e@example.com', Juego__BrevoUrl: this.correo.url } : {}),
      ...(this.opciones.superadmin ? { Juego__CorreoSuperadmin: this.opciones.superadmin } : {}),
    });
    const proceso = spawn('dotnet', [join(pub, 'CienChamacos.Api.dll')], { cwd: pub, env, stdio: ['ignore', 'pipe', 'pipe'] });
    this.proceso = proceso;
    const alRegistro = (b: Buffer) => {
      this.registro += b.toString();
      if (this.registro.length > 200_000) this.registro = this.registro.slice(-100_000);
    };
    proceso.stdout?.on('data', alRegistro);
    proceso.stderr?.on('data', alRegistro);

    const limite = Date.now() + 40_000;
    for (;;) {
      try {
        const r = await fetch(`${this.url}/salud`);
        if (r.ok) return;
      } catch {
        // todavía no escucha
      }
      if (proceso.exitCode !== null) throw new Error(`El servidor salió con código ${proceso.exitCode}\n${this.registro}`);
      if (Date.now() > limite) throw new Error(`El servidor no respondió /salud en 40 s\n${this.registro}`);
      await new Promise((r) => setTimeout(r, 150));
    }
  }

  /** Mata el proceso de golpe (como un `kill -9`) y espera a que termine. */
  async matar(): Promise<void> {
    const p = this.proceso;
    this.proceso = null;
    if (!p || p.exitCode !== null) return;
    await new Promise<void>((ok) => {
      p.once('exit', () => ok());
      p.kill('SIGKILL');
    });
  }

  /** Reinicio del servidor: mismo puerto, misma base, misma carpeta de llaves. */
  async reiniciar(): Promise<void> {
    await this.matar();
    await this.iniciar();
  }

  async detener(): Promise<void> {
    await this.matar();
    await this.correo?.cerrar();
    rmSync(this.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  }
}
