import { expect, type Locator, type Page } from '@playwright/test';
import { escapar, type PreguntaCsv } from './csv';
import { PIN_PRESENTADOR, PIN_STAFF } from './rutas';
import { Vigia, type Casilla, type Comun, type Sobre, type Vista } from './vigia';

export type Equipo = 'A' | 'B';

export interface EquipoNuevo {
  nombre: string;
  integrantes: string[];
}

export const LOS_TAMALEROS: EquipoNuevo = { nombre: 'Los Tamaleros', integrantes: ['Luis', 'Ana', 'Beto'] };
export const LAS_POZOLERAS: EquipoNuevo = { nombre: 'Las Pozoleras', integrantes: ['Carmen', 'Diana', 'Elena'] };

const sinReloj = (c: Comun) => ({ ...c, ahoraEpochMs: 0 });

/** Texto sin acentos ni mayúsculas, para comparar lo que muestra la pantalla. */
export const normal = (s: string) => s.normalize('NFC').toLocaleLowerCase('es-MX');

/** Una pregunta del CSV reconocida a partir de las respuestas que ve el staff. */
export function reconocerPregunta(preguntas: PreguntaCsv[], casillas: Casilla[]): PreguntaCsv {
  const textos = casillas.map((c) => c.texto).join('|');
  const p = preguntas.find((q) => q.respuestas.map((r) => r.texto).join('|') === textos);
  if (!p) throw new Error(`Ninguna pregunta del CSV coincide con ${textos}`);
  return p;
}

// ---------------------------------------------------------------------------------------------------------------
// Staff
// ---------------------------------------------------------------------------------------------------------------

export class Staff {
  readonly vigia: Vigia;
  constructor(
    readonly page: Page,
    readonly url: string,
  ) {
    this.vigia = new Vigia(page, 'Staff');
  }

  get estado(): Vista {
    return this.vigia.estado;
  }
  get comun(): Comun {
    return this.vigia.estado.comun;
  }
  get comandos(): string[] {
    return this.vigia.estado.comandosPermitidos ?? [];
  }

  comando(c: string): boolean {
    return this.comandos.includes(c);
  }

  boton(nombre: string | RegExp | Locator, exact = true): Locator {
    if (typeof nombre === 'object' && 'click' in nombre) return nombre;
    return this.page.getByRole('button', { name: nombre, exact: typeof nombre === 'string' ? exact : undefined });
  }

  async teclearPin(pin: string) {
    for (const d of pin) await this.page.getByRole('button', { name: d, exact: true }).click();
  }

  /** Abre /staff, escribe el PIN con el teclado de pantalla y espera a pasar a la pantalla del staff. */
  async iniciarSesion(pin = PIN_STAFF) {
    await this.page.goto('/staff');
    await expect(this.page.getByRole('heading', { name: 'ENTRA CON TU PIN' })).toBeVisible();
    const sesion = this.page.waitForResponse((r) => r.url().endsWith('/api/sesion') && r.request().method() === 'POST');
    await this.teclearPin(pin);
    expect((await sesion).status()).toBe(204);
    // HALLAZGO H-01 (e2e/HALLAZGOS.md): tras el PIN correcto la app navega a la misma URL y se queda en la pantalla del PIN.
    // Mientras no se corrija, las pruebas recargan la página (la sesión queda en sessionStorage y la cookie).
    await this.page.reload();
    await expect(this.page.getByRole('heading', { name: 'ENTRA CON TU PIN' })).toBeHidden();
  }

  /**
   * Crea la partida desde la pantalla "Nueva partida". Las pruebas dependen del orden del CSV (las preguntas salen en el orden
   * de la lista), así que por defecto apaga "Preguntas en orden aleatorio" (D-43); la app lo trae activado.
   */
  async crearPartida(a: EquipoNuevo = LOS_TAMALEROS, b: EquipoNuevo = LAS_POZOLERAS, multiplicadores?: number[], ordenAleatorio = false, relojes = false, ciclosMuerteSubita?: number) {
    const p = this.page;
    await expect(p.getByRole('heading', { name: 'NUEVA PARTIDA' })).toBeVisible();
    const interruptor = p.getByRole('switch', { name: 'Preguntas en orden aleatorio' });
    await expect(interruptor).toBeChecked(); // activado por defecto
    if (!ordenAleatorio) await interruptor.uncheck();
    await p.getByRole('textbox', { name: 'Nombre del equipo 1' }).fill(a.nombre);
    await p.locator('#integrantes1').fill(a.integrantes.join('\n'));
    await p.getByRole('textbox', { name: 'Nombre del equipo 2' }).fill(b.nombre);
    await p.locator('#integrantes2').fill(b.integrantes.join('\n'));
    if (multiplicadores) {
      const rondas = p.getByLabel('Menos rondas');
      for (let i = 0; i < 8; i++) await rondas.click();
      for (let i = 0; i < multiplicadores.length; i++) await p.getByLabel('Más rondas').click();
      for (let i = 0; i < multiplicadores.length; i++) {
        const boton = p.getByLabel(new RegExp(`^Ronda ${i + 1}, por `));
        for (let k = 0; k < 3; k++) {
          const etiqueta = (await boton.getAttribute('aria-label')) ?? '';
          if (etiqueta.endsWith(`por ${multiplicadores[i]}`)) break;
          await boton.click();
        }
      }
    }
    // R-CAC-14, D-47: apagado por defecto; con un número, la muerte súbita cambia la pregunta tras esos ciclos.
    const cambiar = p.getByRole('switch', { name: 'Cambiar pregunta en muerte súbita' });
    await expect(cambiar).not.toBeChecked();
    if (ciclosMuerteSubita !== undefined) {
      await cambiar.check();
      const cifra = p.locator('.ciclos .cifra');
      await expect(cifra).toHaveText('2');
      for (let i = 2; i < ciclosMuerteSubita; i++) await p.getByLabel('Más ciclos').click();
      for (let i = 2; i > ciclosMuerteSubita; i--) await p.getByLabel('Menos ciclos').click();
      await expect(cifra).toHaveText(String(ciclosMuerteSubita));
    }
    await this.boton('CREAR PARTIDA').click();
    await this.esperarFase('Preparando');
    // Las partidas nuevas nacen en modo manual, sin relojes (D-44): quien necesite relojes los activa con el interruptor de "Más acciones".
    expect(this.vigia.comun?.modoManual).toBe(true);
    if (relojes) await this.activarRelojes();
  }

  /** Quita el modo manual desde "Más acciones" (el servidor vuelve a programar relojes). */
  async activarRelojes() {
    await this.masAcciones();
    await this.page.getByRole('dialog', { name: 'MÁS ACCIONES' }).getByRole('switch', { name: 'Modo manual (sin relojes)' }).click();
    await expect.poll(() => this.vigia.comun?.modoManual).toBe(false);
    await this.page.keyboard.press('Escape');
    await expect(this.page.getByRole('dialog', { name: 'MÁS ACCIONES' })).toBeHidden();
  }

  /** Espera a que el staff reciba una vista con esa fase. */
  async esperarFase(fase: string) {
    await expect.poll(() => this.vigia.comun?.fase, { message: `fase del staff (${fase})` }).toBe(fase);
  }

  async esperarComando(comando: string, presente = true) {
    await expect
      .poll(() => this.comandos.includes(comando), { message: `comando ${comando} ${presente ? 'permitido' : 'no permitido'}` })
      .toBe(presente);
  }

  /** Toca un botón y espera a que el servidor mande una vista nueva al staff (sin UI optimista). */
  async tocar(nombre: string | RegExp | Locator, exact = true) {
    const antes = this.vigia.ultima?.seq ?? -1;
    const epoca = this.vigia.ultima?.epoca;
    await this.boton(nombre, exact).click();
    await expect
      .poll(() => (this.vigia.ultima?.epoca !== epoca ? Number.MAX_SAFE_INTEGER : (this.vigia.ultima?.seq ?? -1)), {
        message: `vista nueva del staff tras tocar ${nombre}`,
      })
      .toBeGreaterThan(antes);
  }

  /** Toca un botón que solo cambia la pantalla (por ejemplo, pedir confirmación): no espera una vista del servidor. */
  async tocarLocal(nombre: string | RegExp | Locator, exact = true) {
    await this.boton(nombre, exact).click();
  }

  /** Toca el botón de una respuesta de la lista (por su número, 1..N). */
  async responder(numero: number) {
    await this.tocar(new RegExp(`^${numero}\\. `));
  }

  /** Mantiene pulsado un botón "mantén pulsado" hasta que se completa. */
  async mantener(nombre: string | RegExp) {
    const antes = this.vigia.ultima?.seq ?? -1;
    const b = this.boton(nombre);
    const caja = (await b.boundingBox())!;
    await this.page.mouse.move(caja.x + caja.width / 2, caja.y + caja.height / 2);
    await this.page.mouse.down();
    // El botón dispara a los 800 ms sin soltar; la señal de que se completó es la vista nueva del servidor.
    await expect.poll(() => this.vigia.ultima?.seq ?? -1).toBeGreaterThan(antes);
    await this.page.mouse.up();
  }

  async masAcciones() {
    await this.boton('Más acciones').click();
    await expect(this.page.getByRole('dialog', { name: 'MÁS ACCIONES' })).toBeVisible();
  }

  async pausar() {
    await this.masAcciones();
    await this.boton('Pausar partida').click();
    await expect.poll(() => this.vigia.comun?.pausa).toBe('Operativa');
  }

  async reanudar() {
    await this.tocar('REANUDAR');
    await expect.poll(() => this.vigia.comun?.pausa).toBeNull();
  }

  /** Atajo de rondas: marca el primero y revela todas las que se pidan. */
  async cerrarHoja() {
    await this.boton('CERRAR').click();
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Tablero
// ---------------------------------------------------------------------------------------------------------------

export class Tablero {
  readonly vigia: Vigia;
  constructor(
    readonly page: Page,
    readonly url: string,
  ) {
    this.vigia = new Vigia(page, 'Tablero');
  }

  get comun(): Comun {
    return this.vigia.estado.comun;
  }

  async abrir() {
    await this.page.goto('/tablero');
  }

  /** Todo el HTML de la pantalla (texto y atributos), en minúsculas. */
  async html(): Promise<string> {
    // Sin <style> ni <script>: el CSS de la app tiene clases como `.v-celular` que no son contenido de la pantalla.
    return normal(
      await this.page.evaluate(() => {
        const copia = document.documentElement.cloneNode(true) as HTMLElement;
        copia.querySelectorAll('style, script').forEach((e) => e.remove());
        return copia.outerHTML;
      }),
    );
  }

  async contiene(texto: string): Promise<boolean> {
    return conPalabra(await this.html(), texto);
  }

  /** El texto visible de la pantalla (lo que ve el público). */
  async visible(): Promise<string> {
    return normal(await this.page.evaluate(() => document.body.innerText));
  }

  /** Falla si algún texto de una respuesta sin revelar aparece en el DOM del tablero (texto o atributos). */
  async verificarSinFuga(ocultas: string[]) {
    const html = await this.html();
    for (const t of ocultas) {
      expect(conPalabra(html, t), `el tablero muestra la respuesta sin revelar "${t}"`).toBe(false);
    }
  }

  /** Las respuestas reveladas sí tienen que estar. */
  async verificarReveladas(reveladas: string[]) {
    for (const t of reveladas) await expect.poll(() => this.contiene(t), { message: `el tablero muestra "${t}"` }).toBe(true);
  }

  /** El lienzo de 1920×1080 cabe en la ventana y nada se sale de él ni hace scroll. */
  async verificarSinRecortes() {
    const r = await this.page.evaluate(() => {
      const ventana = { ancho: window.innerWidth, alto: window.innerHeight };
      const lienzo = document.querySelector('.lienzo') as HTMLElement | null;
      const caja = lienzo?.getBoundingClientRect();
      const escala = caja ? caja.width / 1920 : 0;
      const fuera: string[] = [];
      if (lienzo && caja) {
        const lim = { x0: caja.left - 2, y0: caja.top - 2, x1: caja.right + 2, y1: caja.bottom + 2 };
        for (const el of Array.from(lienzo.querySelectorAll<HTMLElement>('*'))) {
          if (el.closest('.confeti, [aria-hidden="true"]')) continue;
          const cs = getComputedStyle(el);
          if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') continue;
          const b = el.getBoundingClientRect();
          if (b.width === 0 || b.height === 0) continue;
          // Solo elementos con contenido propio: texto directo o imágenes.
          const tieneTexto = Array.from(el.childNodes).some((n) => n.nodeType === 3 && (n.textContent ?? '').trim());
          if (!tieneTexto && el.tagName !== 'IMG') continue;
          if (b.left < lim.x0 || b.top < lim.y0 || b.right > lim.x1 || b.bottom > lim.y1) {
            fuera.push(`${el.tagName.toLowerCase()}.${el.className} "${(el.textContent ?? '').trim().slice(0, 30)}" [${Math.round(b.left)},${Math.round(b.top)},${Math.round(b.right)},${Math.round(b.bottom)}]`);
          }
          // Texto recortado por su propia caja.
          if (tieneTexto && cs.display !== 'inline' && (el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 10) && cs.overflow !== 'visible') {
            fuera.push(`recortado: ${el.tagName.toLowerCase()}.${el.className} "${(el.textContent ?? "").trim().slice(0, 30)}" scroll ${el.scrollWidth}x${el.scrollHeight} client ${el.clientWidth}x${el.clientHeight}`);
          }
        }
      }
      const doc = document.documentElement;
      return {
        ventana,
        caja: caja ? { x: caja.left, y: caja.top, w: caja.width, h: caja.height } : null,
        escala,
        scroll: { h: doc.scrollWidth > doc.clientWidth + 1, v: doc.scrollHeight > doc.clientHeight + 1 },
        fuera,
      };
    });
    expect(r.caja, 'existe el lienzo del tablero').not.toBeNull();
    const c = r.caja!;
    expect(c.x, 'lienzo dentro de la ventana (izq)').toBeGreaterThanOrEqual(-1);
    expect(c.y, 'lienzo dentro de la ventana (arriba)').toBeGreaterThanOrEqual(-1);
    expect(c.x + c.w, 'lienzo dentro de la ventana (der)').toBeLessThanOrEqual(r.ventana.ancho + 1);
    expect(c.y + c.h, 'lienzo dentro de la ventana (abajo)').toBeLessThanOrEqual(r.ventana.alto + 1);
    // 16:9 a pantalla completa: el lienzo ocupa todo el ancho o todo el alto.
    expect(Math.max(c.w / r.ventana.ancho, c.h / r.ventana.alto), 'el lienzo aprovecha la ventana').toBeGreaterThan(0.99);
    expect(r.scroll, 'sin barras de scroll').toEqual({ h: false, v: false });
    expect(r.fuera, 'elementos fuera del lienzo o recortados').toEqual([]);
  }
}

/** ¿Está `texto` como palabra completa dentro de `html`? ("pozole" no cuenta dentro de "pozoleras".) */
export function conPalabra(html: string, texto: string): boolean {
  return new RegExp(`(?<![\\p{L}\\p{N}])${escapar(normal(texto))}(?![\\p{L}\\p{N}])`, 'u').test(html);
}

// ---------------------------------------------------------------------------------------------------------------
// Presentador
// ---------------------------------------------------------------------------------------------------------------

export class Presentador {
  readonly vigia: Vigia;
  constructor(
    readonly page: Page,
    readonly url: string,
  ) {
    this.vigia = new Vigia(page, 'Presentador');
  }

  get comun(): Comun {
    return this.vigia.estado.comun;
  }

  async iniciarSesion(pin = PIN_PRESENTADOR) {
    await this.page.goto('/presentador');
    await expect(this.page.getByRole('heading', { name: 'ENTRA CON TU PIN' })).toBeVisible();
    const sesion = this.page.waitForResponse((r) => r.url().endsWith('/api/sesion') && r.request().method() === 'POST');
    for (const d of pin) await this.page.getByRole('button', { name: d, exact: true }).click();
    expect((await sesion).status()).toBe(204);
    await this.page.reload(); // H-01
    await expect(this.page.getByRole('heading', { name: 'ENTRA CON TU PIN' })).toBeHidden();
  }
}

export { sinReloj };
export type { Sobre };
