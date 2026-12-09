import { test as base, expect, type Browser, type BrowserContext } from '@playwright/test';
import { CSV_EJEMPLO } from './rutas';
import { leerPreguntas, leerPreguntasDeTexto, type PreguntaCsv } from './csv';
import { Presentador, reconocerPregunta, sinReloj, Staff, Tablero, type EquipoNuevo, LOS_TAMALEROS, LAS_POZOLERAS } from './pantallas';
import { ProxyDeRed } from './proxy';
import { Servidor, type OpcionesServidor } from './servidor';

/**
 * Una sesión de juego de prueba: el servidor real y, para cada rol, un contexto de navegador propio
 * (cookies y sessionStorage separados, como tres dispositivos distintos).
 */
export class Juego {
  /** Las preguntas del CSV con el que arranco el servidor, en su orden (el motor las reparte en ese orden). */
  readonly preguntas: PreguntaCsv[];
  staff!: Staff;
  tablero!: Tablero;
  presentador?: Presentador;
  readonly contextos: BrowserContext[] = [];

  constructor(
    readonly servidor: Servidor,
    private readonly browser: Browser,
  ) {
    this.preguntas = servidor.csvTexto !== undefined ? leerPreguntasDeTexto(servidor.csvTexto) : leerPreguntas(CSV_EJEMPLO);
  }

  async contexto(viewport = { width: 390, height: 844 }, baseURL = this.servidor.url): Promise<BrowserContext> {
    const ctx = await this.browser.newContext({
      baseURL,
      viewport,
      locale: 'es-MX',
      reducedMotion: 'reduce',
    });
    this.contextos.push(ctx);
    return ctx;
  }

  /** Si se pide, el celular del staff llega al servidor por un proxy que las pruebas pueden cortar y restablecer. */
  corte?: ProxyDeRed;

  /** Staff: abre /staff y entra con el PIN. */
  async abrirStaff(entrar = true, opciones: { cortable?: boolean } = {}): Promise<Staff> {
    let url = this.servidor.url;
    if (opciones.cortable) {
      this.corte = await ProxyDeRed.crear(this.servidor.puerto);
      url = this.corte.url;
    }
    const ctx = await this.contexto(undefined, url);
    this.staff = new Staff(await ctx.newPage(), url);
    if (entrar) await this.staff.iniciarSesion();
    return this.staff;
  }

  /** Tablero: sin PIN ni cookie (como el navegador del proyector). */
  async abrirTablero(viewport = { width: 1920, height: 1080 }): Promise<Tablero> {
    const ctx = await this.contexto(viewport);
    this.tablero = new Tablero(await ctx.newPage(), this.servidor.url);
    await this.tablero.abrir();
    return this.tablero;
  }

  async abrirPresentador(): Promise<Presentador> {
    const ctx = await this.contexto();
    this.presentador = new Presentador(await ctx.newPage(), this.servidor.url);
    await this.presentador.iniciarSesion();
    return this.presentador;
  }

  /**
   * Staff + tablero + presentador, con la partida de ejemplo ya creada y en la pantalla "lista para empezar".
   * Las partidas nuevas nacen en modo manual (D-44): como la mayoría de las pruebas dependen de los relojes, aquí se activan
   * por defecto; `relojes: false` deja el modo manual de arranque. */
  async prepararPartida(
    opciones: { presentador?: boolean; a?: EquipoNuevo; b?: EquipoNuevo; multiplicadores?: number[]; staffCortable?: boolean; viewportTablero?: { width: number; height: number }; ordenAleatorio?: boolean; relojes?: boolean; ciclosMuerteSubita?: number } = {},
  ) {
    await this.abrirStaff(true, { cortable: opciones.staffCortable });
    await this.abrirTablero(opciones.viewportTablero);
    if (opciones.presentador !== false) await this.abrirPresentador();
    await this.staff.crearPartida(opciones.a ?? LOS_TAMALEROS, opciones.b ?? LAS_POZOLERAS, opciones.multiplicadores, opciones.ordenAleatorio, opciones.relojes ?? true, opciones.ciclosMuerteSubita);
    await this.sincronizar();
  }

  /** EMPEZAR PARTIDA, "Reglas" y SIGUIENTE hasta quedar en el cara a cara de la ronda 1. */
  async empezar() {
    await this.staff.tocar('EMPEZAR PARTIDA');
    await expect.poll(() => this.staff.comun.ronda?.numero).toBe(0);
    await this.sincronizar();
    await this.staff.tocar('SIGUIENTE');
    await this.staff.esperarFase('CaraACara');
    await this.sincronizar();
  }

  /** Botón del equipo en las pantallas del staff (marcar primero, elegir control). */
  boton(equipo: 'A' | 'B'): RegExp {
    return equipo === 'A' ? /^Los Tamaleros/ : /^Las Pozoleras/;
  }

  /** Marca a ese equipo como el que ganó el botón y verifica las tres pantallas. */
  async marcarPrimero(equipo: 'A' | 'B') {
    await this.staff.tocar(this.boton(equipo));
    await this.verificarRapido(); // corre el R5 del cara a cara
  }

  /** Revela las respuestas (por número) en el turno del control, verificando las pantallas en cada paso. */
  async revelar(...numeros: number[]) {
    for (const n of numeros) {
      await this.staff.responder(n);
      await this.verificar();
    }
  }

  /** Marca `n` errores (X) en el turno del equipo en control. */
  async marcarX(n = 1) {
    for (let i = 0; i < n; i++) {
      const antes = this.staff.comun.xs;
      await this.staff.tocar('MARCAR X');
      await expect.poll(() => this.staff.comun.xs).toBe(antes + 1);
      await this.verificar();
    }
  }

  /**
   * En FinRonda el servidor ya repartió el banco (R-BAN-02). Corrige el reparto: lo pasa a ese equipo (dos toques)
   * y espera a que el servidor lo confirme con el beneficiario nuevo.
   */
  async corregirReparto(equipo: 'A' | 'B') {
    const corto = equipo === 'A' ? 'TAMALEROS' : 'POZOLERAS';
    await this.staff.tocarLocal(new RegExp(`^CORREGIR: DAR A ${corto}`));
    await this.staff.tocar(new RegExp(`^TOCA OTRA VEZ: DAR \\d+ A ${corto}`));
    await expect.poll(() => this.staff.vigia.ultima?.payload.beneficiario).toBe(equipo);
    await this.verificar();
  }

  /** La pregunta del CSV que está en juego (la reconoce por las respuestas que ve el staff). */
  get pregunta(): PreguntaCsv {
    return reconocerPregunta(this.preguntas, this.staff.estado.casillas);
  }

  /** Espera a que las pantallas abiertas muestren el mismo estado que el staff. */
  async sincronizar() {
    const otras = [this.tablero?.vigia, this.presentador?.vigia].filter((v) => !!v);
    await expect
      .poll(
        () => {
          const s = this.staff.vigia.comun;
          if (!s) return 'sin vista del staff';
          const dif = otras.filter((v) => !v.comun || JSON.stringify(sinReloj(v.comun)) !== JSON.stringify(sinReloj(s)));
          return dif.length ? `desfasadas: ${dif.map((v) => v.rol).join(', ')}` : 'ok';
        },
        { message: 'las pantallas coinciden con el staff' },
      )
      .toBe('ok');
  }

  /**
   * En FinRonda: el staff muestra lo que faltó (MOSTRAR TODAS, o MOSTRAR si queda una) y espera a que el tablero lo
   * reciba (R-BAN-03, D-38). Si no faltó ninguna no hace nada.
   */
  async mostrarRestantes() {
    const { staff, tablero } = this;
    const pendientes = [...(staff.estado.restantesPorMostrar ?? [])];
    if (!pendientes.length) return;
    if (pendientes.length > 1) await staff.tocar('MOSTRAR TODAS');
    else await staff.tocar(new RegExp(`^MOSTRAR ${pendientes[0]}\\. `));
    await expect.poll(() => staff.estado.restantesPorMostrar?.length).toBe(0);
    await expect
      .poll(() => tablero?.vigia.estado.casillas.filter((c) => pendientes.includes(c.numero)).every((c) => c.texto !== null && c.puntos === 0) ?? true, {
        message: 'el tablero recibe lo que faltó',
      })
      .toBe(true);
    await this.verificar();
  }

  /** Pasa a la siguiente ronda, al desempate o al final: antes muestra lo que faltó, porque SIGUIENTE espera (D-38). */
  async siguienteRonda() {
    await this.mostrarRestantes();
    await this.staff.tocar('SIGUIENTE');
  }

  /** Lo que el tablero NO debe mostrar ahora: las respuestas de la pregunta actual que siguen sin revelar. */
  ocultas(): string[] {
    // En FinRonda solo lo que el staff aún no mostró; ya mostradas, llegan como "vale 0" (R-BAN-03, D-38).
    if (this.staff.comun.fase === 'FinRonda') {
      const pendientes = this.staff.estado.restantesPorMostrar ?? [];
      return this.staff.estado.casillas.filter((c) => pendientes.includes(c.numero)).map((c) => c.texto!);
    }
    if (['Terminada', 'Abandonada', 'Preparando'].includes(this.staff.comun.fase)) return [];
    return this.staff.estado.casillas.filter((c) => !c.revelada && c.puntos !== 0).map((c) => c.texto!);
  }

  reveladas(): string[] {
    return this.staff.estado.casillas.filter((c) => c.revelada).map((c) => c.texto!);
  }

  /**
   * Verificación de todos los pasos: el tablero coincide con el staff, muestra lo revelado
   * y su DOM no contiene ni una respuesta sin revelar.
   */
  async verificar() {
    await this.sincronizar();
    const tablero = this.tablero;
    if (!tablero) return;
    // Solo el cara a cara y la ronda dibujan el tablero de respuestas (el robo y el fin de ronda tienen otras pantallas).
    if (['CaraACara', 'Control', 'Desempate'].includes(this.staff.comun.fase)) await tablero.verificarReveladas(this.reveladas());
    await tablero.verificarSinFuga(this.ocultas());
    expect(tablero.vigia.fugas, 'vistas del tablero con respuestas sin revelar').toEqual([]);
  }

  /**
   * Verificación liviana para los momentos con reloj corriendo (R5 de 5 s, R10 de 10 s): las pantallas coinciden y
   * el tablero no recibe ni muestra una respuesta sin revelar; no espera a que se dibuje lo revelado.
   */
  async verificarRapido() {
    await this.sincronizar();
    await this.tablero?.verificarSinFuga(this.ocultas());
    if (this.tablero) expect(this.tablero.vigia.fugas, 'vistas del tablero con respuestas sin revelar').toEqual([]);
  }

  async cerrar() {
    for (const c of this.contextos) await c.close().catch(() => undefined);
    await this.corte?.cerrar();
  }
}

interface Fixtures {
  opcionesServidor: OpcionesServidor;
  servidor: Servidor;
  juego: Juego;
}

export const test = base.extend<Fixtures>({
  opcionesServidor: [{}, { option: true }],
  servidor: async ({ opcionesServidor }, use, info) => {
    const s = await Servidor.crear(opcionesServidor);
    await use(s);
    if (info.status !== info.expectedStatus) await info.attach('log-del-servidor', { body: s.log, contentType: 'text/plain' });
    await s.detener();
  },
  juego: async ({ servidor, browser }, use, info) => {
    const j = new Juego(servidor, browser);
    await use(j);
    if (info.status !== info.expectedStatus) {
      for (const [i, c] of j.contextos.entries()) {
        for (const [k, p] of c.pages().entries()) {
          await info.attach(`pantalla-${i}-${k}`, { body: await p.screenshot().catch(() => Buffer.alloc(0)), contentType: 'image/png' });
        }
      }
    }
    await j.cerrar();
  },
});

export { expect };
