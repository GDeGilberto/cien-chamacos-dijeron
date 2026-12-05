import { HubConnection, HubConnectionBuilder, HubConnectionState, LogLevel } from '@microsoft/signalr';
import { AvisoServidor, ResultadoComando, RolPantalla, SobreComando, SobreVista } from './contratos';
import { FuenteDeVistas, OyenteDeVistas } from './fuente-de-vistas';

const RUTA_HUB = '/hub/juego';

/** Espera entre reintentos: 0.5 s, 1 s, 2 s y luego cada 3 s, para siempre (la red del evento es local). */
export function esperaReintento(intento: number): number {
  return [500, 1000, 2000][intento] ?? 3000;
}

/** Transporte real: hub SignalR `/hub/juego` (docs/06-contratos.md). */
export class FuenteSignalR implements FuenteDeVistas {
  private conexion: HubConnection | null = null;
  private oyente: OyenteDeVistas | null = null;
  private cerrada = false;

  constructor(private readonly crear: () => HubConnection = crearConexion) {}

  async conectar(oyente: OyenteDeVistas): Promise<void> {
    this.oyente = oyente;
    const conexion = this.crear();
    this.conexion = conexion;
    conexion.on('Vista', (sobre: SobreVista) => this.oyente?.vista(sobre));
    conexion.on('Aviso', (aviso: AvisoServidor) => this.oyente?.aviso(aviso));
    conexion.onreconnecting(() => this.oyente?.estado('reconectando'));
    conexion.onreconnected(() => this.oyente?.estado('conectado'));
    conexion.onclose(() => {
      if (!this.cerrada) {
        this.oyente?.estado('reconectando');
        void this.arrancar(0);
      }
    });
    this.oyente.estado('conectando');
    await this.arrancar(0);
  }

  unirse(partidaId: string, rol: RolPantalla): Promise<SobreVista> {
    return this.hub().invoke<SobreVista>('Unirse', partidaId, rol);
  }

  enviar(sobre: SobreComando): Promise<ResultadoComando> {
    const hub = this.hub();
    if (hub.state !== HubConnectionState.Connected) {
      return Promise.reject(new Error('Sin conexión'));
    }
    return hub.invoke<ResultadoComando>('Enviar', sobre);
  }

  async desconectar(): Promise<void> {
    this.cerrada = true;
    await this.conexion?.stop();
  }

  private hub(): HubConnection {
    if (!this.conexion) throw new Error('Llama conectar() primero');
    return this.conexion;
  }

  /** El primer `start()` no reintenta solo: lo hacemos aquí, sin rendirnos. */
  private async arrancar(intento: number): Promise<void> {
    if (this.cerrada || !this.conexion) return;
    try {
      await this.conexion.start();
      this.oyente?.estado('conectado');
    } catch {
      this.oyente?.estado(intento === 0 ? 'conectando' : 'reconectando');
      await new Promise((r) => setTimeout(r, esperaReintento(intento)));
      await this.arrancar(intento + 1);
    }
  }
}

function crearConexion(): HubConnection {
  return new HubConnectionBuilder()
    .withUrl(RUTA_HUB)
    .withAutomaticReconnect({ nextRetryDelayInMilliseconds: (c) => esperaReintento(c.previousRetryCount) })
    .configureLogging(LogLevel.Warning)
    .build();
}
