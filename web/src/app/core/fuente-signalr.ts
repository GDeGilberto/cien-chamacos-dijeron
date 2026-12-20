import { HubConnection, HubConnectionBuilder, HubConnectionState, LogLevel } from '@microsoft/signalr';
import { AvisoServidor, ResultadoComando, RolPantalla, SobreComando, SobreVista } from './contratos';
import { ErrorDelServidor, FuenteDeVistas, OyenteDeVistas, MotivoDeDesplazo, RespuestaDePedirEntrada, RespuestaDeTomarControl, ResultadoDeEntrada, SolicitudDeEntrada } from './fuente-de-vistas';
import { instanciaDeEsteCelular } from './instancia';

const RUTA_HUB = '/hub/juego';

/** Espera entre reintentos: 0.5 s, 1 s, 2 s y luego cada 3 s, para siempre (la red del evento es local). */
export function esperaReintento(intento: number): number {
  return [500, 1000, 2000][intento] ?? 3000;
}

/**
 * Traduce el error de `invoke`. Un `HubException` del servidor llega como
 * "… HubException: NoPermitido: …": es una decisión, no una caída de red. Lo demás se deja igual.
 */
export function traducirError(e: unknown): unknown {
  const mensaje = e instanceof Error ? e.message : String(e);
  const i = mensaje.indexOf('HubException:');
  if (i < 0) return e;
  const detalle = mensaje.slice(i + 'HubException:'.length).trim();
  const codigo = /^([A-Za-z]+):/.exec(detalle)?.[1] ?? null;
  const reintentable = /intenta otra vez/i.test(detalle);
  return new ErrorDelServidor(detalle, codigo, reintentable);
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
    conexion.on('SolicitudDeEntrada', (s: SolicitudDeEntrada) => this.oyente?.solicitud?.(s));
    conexion.on('SolicitudCancelada', () => this.oyente?.solicitudCancelada?.());
    conexion.on('EntradaResuelta', (r: { resultado: ResultadoDeEntrada }) => this.oyente?.entradaResuelta?.(r.resultado));
    conexion.on('Desplazado', (d?: { motivo?: MotivoDeDesplazo }) => this.oyente?.desplazado?.(d?.motivo === 'Organizador' || d?.motivo === 'Pantalla' ? d.motivo : 'Cedio'));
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
    return this.hub()
      .invoke<SobreVista>('Unirse', partidaId, rol)
      .catch((e: unknown) => Promise.reject(traducirError(e)));
  }

  enviar(sobre: SobreComando): Promise<ResultadoComando> {
    const hub = this.hub();
    if (hub.state !== HubConnectionState.Connected) {
      return Promise.reject(new Error('Sin conexión'));
    }
    return hub.invoke<ResultadoComando>('Enviar', sobre).catch((e: unknown) => Promise.reject(traducirError(e)));
  }

  informarSonido(activo: boolean): Promise<void> {
    const hub = this.hub();
    if (hub.state !== HubConnectionState.Connected) return Promise.reject(new Error('Sin conexión'));
    return hub.invoke('InformarSonido', activo).catch((e: unknown) => Promise.reject(traducirError(e)));
  }

  pedirEntrada(rol: 'Staff' | 'Presentador'): Promise<RespuestaDePedirEntrada> {
    return this.hub()
      .invoke<RespuestaDePedirEntrada>('PedirEntrada', rol)
      .catch((e: unknown) => Promise.reject(traducirError(e)));
  }

  noMolestar(rol: 'Staff' | 'Presentador', activo: boolean): Promise<{ activo: boolean; hasta: string | null }> {
    return this.hub()
      .invoke<{ activo: boolean; hasta: string | null }>('NoMolestar', rol, activo)
      .catch((e: unknown) => Promise.reject(traducirError(e)));
  }

  tomarControl(rol: 'Staff' | 'Presentador'): Promise<RespuestaDeTomarControl> {
    return this.hub()
      .invoke<RespuestaDeTomarControl>('TomarControl', rol)
      .catch((e: unknown) => Promise.reject(traducirError(e)));
  }

  async responderEntrada(permitir: boolean): Promise<void> {
    await this.hub()
      .invoke('ResponderEntrada', permitir)
      .catch((e: unknown) => Promise.reject(traducirError(e)));
  }

  async cancelarEntrada(): Promise<void> {
    await this.hub()
      .invoke('CancelarEntrada')
      .catch((e: unknown) => Promise.reject(traducirError(e)));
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
    .withUrl(`${RUTA_HUB}?instancia=${instanciaDeEsteCelular()}`)
    .withAutomaticReconnect({ nextRetryDelayInMilliseconds: (c) => esperaReintento(c.previousRetryCount) })
    .configureLogging(LogLevel.Warning)
    .build();
}
