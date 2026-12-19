import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

interface CorreoRecibido {
  para: string;
  asunto: string;
  texto: string;
}

/**
 * Un Brevo de mentiras: el servidor real le manda los correos igual que a Brevo (mismo código de envío, otra URL) y
 * las pruebas leen de aquí el código de 6 números que llegaría a la bandeja.
 */
export class CorreoFalso {
  private constructor(
    private readonly servidor: Server,
    readonly recibidos: CorreoRecibido[],
  ) {}

  static async crear(): Promise<CorreoFalso> {
    const recibidos: CorreoRecibido[] = [];
    const servidor = createServer((req, res) => {
      const trozos: Buffer[] = [];
      req.on('data', (t: Buffer) => trozos.push(t));
      req.on('end', () => {
        try {
          const cuerpo = JSON.parse(Buffer.concat(trozos).toString('utf8')) as { to: { email: string }[]; subject: string; textContent: string };
          recibidos.push({ para: cuerpo.to[0].email.toLowerCase(), asunto: cuerpo.subject, texto: cuerpo.textContent });
          res.writeHead(201, { 'Content-Type': 'application/json' }).end('{"messageId":"e2e"}');
        } catch {
          res.writeHead(400).end();
        }
      });
    });
    await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok));
    return new CorreoFalso(servidor, recibidos);
  }

  get url() {
    return `http://127.0.0.1:${(this.servidor.address() as AddressInfo).port}/v3/smtp/email`;
  }

  /** El último código de 6 números que se mandó a ese correo (espera a que llegue). */
  async codigoPara(correo: string, esperaMs = 15_000): Promise<string> {
    const limite = Date.now() + esperaMs;
    for (;;) {
      const ultimo = [...this.recibidos].reverse().find((r) => r.para === correo.toLowerCase());
      const codigo = ultimo && /\b(\d{6})\b/.exec(ultimo.texto)?.[1];
      if (codigo) return codigo;
      if (Date.now() > limite) throw new Error(`No llegó ningún código a ${correo}`);
      await new Promise((r) => setTimeout(r, 100));
    }
  }

  /** La contraseña temporal que se mandó al superadmin (espera a que llegue). */
  async temporalPara(correo: string, esperaMs = 15_000): Promise<string> {
    const limite = Date.now() + esperaMs;
    for (;;) {
      const ultimo = [...this.recibidos].reverse().find((r) => r.para === correo.toLowerCase());
      const temporal = ultimo && /Contraseña temporal: (\S+)/.exec(ultimo.texto)?.[1];
      if (temporal) return temporal;
      if (Date.now() > limite) throw new Error(`No llegó ninguna contraseña temporal a ${correo}`);
      await new Promise((r) => setTimeout(r, 100));
    }
  }

  cerrar(): Promise<void> {
    return new Promise((ok) => this.servidor.close(() => ok()));
  }
}
