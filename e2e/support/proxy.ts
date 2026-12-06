import { createServer, connect, type Server, type Socket } from 'node:net';

/**
 * Un proxy TCP entre el navegador del staff y el servidor, para simular que se cae la red del celular:
 * `cortar()` tira todas las conexiones abiertas y rechaza las nuevas (SignalR reintenta solo);
 * `restablecer()` vuelve a dejar pasar el tráfico. El servidor no se entera de nada más que de los cierres.
 */
export class ProxyDeRed {
  private cortado = false;
  private readonly sockets = new Set<Socket>();
  private constructor(
    private readonly escucha: Server,
    readonly puerto: number,
  ) {}

  static async crear(puertoDestino: number): Promise<ProxyDeRed> {
    let proxy!: ProxyDeRed;
    const escucha = createServer((cliente) => {
      if (proxy.cortado) {
        cliente.destroy();
        return;
      }
      const servidor = connect(puertoDestino, '127.0.0.1');
      proxy.sockets.add(cliente).add(servidor);
      const cerrar = () => {
        cliente.destroy();
        servidor.destroy();
        proxy.sockets.delete(cliente);
        proxy.sockets.delete(servidor);
      };
      cliente.on('error', cerrar).on('close', cerrar);
      servidor.on('error', cerrar).on('close', cerrar);
      cliente.pipe(servidor);
      servidor.pipe(cliente);
    });
    await new Promise<void>((ok) => escucha.listen(0, '127.0.0.1', ok));
    const { port } = escucha.address() as { port: number };
    proxy = new ProxyDeRed(escucha, port);
    return proxy;
  }

  get url() {
    return `http://127.0.0.1:${this.puerto}`;
  }

  get estaCortada() {
    return this.cortado;
  }

  cortar() {
    this.cortado = true;
    for (const s of [...this.sockets]) s.destroy();
    this.sockets.clear();
  }

  restablecer() {
    this.cortado = false;
  }

  async cerrar() {
    this.cortar();
    await new Promise<void>((ok) => this.escucha.close(() => ok()));
  }
}
