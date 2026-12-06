import type { Page } from '@playwright/test';

export interface Resultado {
  aceptado: boolean;
  rechazo: { codigo: string; mensaje: string } | null;
  version: number;
}

export interface Sobre {
  tipo: string;
  commandId: string;
  turnoId: number | null;
  payload: Record<string, unknown>;
}

/**
 * Un cliente SignalR "a mano" que corre DENTRO de la página (mismo origen y mismas cookies que la pantalla):
 * negocia, abre un WebSocket y habla el protocolo JSON del hub. Sirve para probar lo que la interfaz no deja
 * hacer (comandos desde el tablero, el mismo `commandId` dos veces, un `turnoId` viejo).
 */
export class HubEnPagina {
  private constructor(
    private readonly page: Page,
    private readonly id: string,
  ) {}

  static async abrir(page: Page): Promise<HubEnPagina> {
    const id = `hub${Math.random().toString(36).slice(2)}`;
    await page.evaluate(async (id) => {
      const w = window as unknown as Record<string, unknown>;
      const neg = await fetch('/hub/juego/negotiate?negotiateVersion=1', { method: 'POST', credentials: 'same-origin' });
      if (!neg.ok) throw new Error(`negotiate ${neg.status}`);
      const datos = (await neg.json()) as { connectionToken?: string; connectionId: string };
      const token = datos.connectionToken ?? datos.connectionId;
      const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/hub/juego?id=${encodeURIComponent(token)}`);
      const pendientes = new Map<string, { ok: (v: unknown) => void; mal: (e: Error) => void }>();
      const eventos: unknown[] = [];
      let saludo!: () => void;
      const listo = new Promise<void>((ok) => (saludo = ok));
      ws.onmessage = (e) => {
        for (const t of String(e.data).split('\x1e')) {
          if (!t) continue;
          const m = JSON.parse(t) as { type?: number; invocationId?: string; result?: unknown; error?: string; target?: string; arguments?: unknown[] };
          if (m.type === undefined) saludo();
          else if (m.type === 3 && m.invocationId) {
            const p = pendientes.get(m.invocationId);
            pendientes.delete(m.invocationId);
            if (m.error) p?.mal(new Error(m.error));
            else p?.ok(m.result);
          } else if (m.type === 1) eventos.push({ target: m.target, args: m.arguments });
        }
      };
      await new Promise<void>((ok, mal) => {
        ws.onopen = () => ok();
        ws.onerror = () => mal(new Error('no abrió el WebSocket'));
      });
      ws.send('{"protocol":"json","version":1}\x1e');
      await listo;
      const ping = setInterval(() => ws.readyState === 1 && ws.send('{"type":6}\x1e'), 10_000);
      let n = 0;
      w[id] = {
        invocar: (target: string, args: unknown[]) =>
          new Promise((ok, mal) => {
            const invocationId = String(++n);
            pendientes.set(invocationId, { ok, mal });
            ws.send(JSON.stringify({ type: 1, invocationId, target, arguments: args }) + '\x1e');
          }),
        eventos,
        cerrar: () => {
          clearInterval(ping);
          ws.close();
        },
      };
    }, id);
    return new HubEnPagina(page, id);
  }

  /** Invoca un método del hub. Si el servidor lanza un HubException, esto lanza con su mensaje. */
  async invocar<T = unknown>(metodo: string, ...args: unknown[]): Promise<T> {
    const r = await this.page.evaluate(
      async ({ id, metodo, args }) => {
        const h = (window as unknown as Record<string, { invocar: (t: string, a: unknown[]) => Promise<unknown> }>)[id];
        try {
          return { ok: await h.invocar(metodo, args) };
        } catch (e) {
          return { error: e instanceof Error ? e.message : String(e) };
        }
      },
      { id: this.id, metodo, args },
    );
    if ('error' in r) throw new Error(r.error);
    return r.ok as T;
  }

  unirse(partidaId: string, rol: 'Tablero' | 'Staff' | 'Presentador') {
    return this.invocar('Unirse', partidaId, rol);
  }

  enviar(sobre: Sobre): Promise<Resultado> {
    return this.invocar<Resultado>('Enviar', sobre);
  }

  async eventos(): Promise<{ target: string; args: unknown[] }[]> {
    return this.page.evaluate((id) => (window as unknown as Record<string, { eventos: never[] }>)[id].eventos, this.id);
  }

  async cerrar() {
    await this.page.evaluate((id) => (window as unknown as Record<string, { cerrar: () => void }>)[id].cerrar(), this.id).catch(() => undefined);
  }
}

export const nuevoCommandId = () => crypto.randomUUID();
