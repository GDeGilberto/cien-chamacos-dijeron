import { InjectionToken } from '@angular/core';
import { HubConnection, HubConnectionBuilder, LogLevel } from '@microsoft/signalr';
import { esModoDemo } from './demo';
import { SobreVista } from './contratos';
import { EstadoTransporte } from './fuente-de-vistas';
import { esperaReintento, traducirError } from './fuente-signalr';
import { instanciaDeEsteCelular } from './instancia';

/** `Espiar` del hub (R-ADM-25): la partida en curso de la sala y la última vista de cada pantalla. Sin partida, `partidaId` es null. */
export interface RespuestaDeEspiar {
  salaId: string;
  partidaId: string | null;
  tablero: SobreVista<'Tablero'> | null;
  staff: SobreVista<'Staff'> | null;
  presentador: SobreVista<'Presentador'> | null;
}

export interface OyenteDeEspectador {
  vista(sobre: SobreVista): void;
  estado(estado: EstadoTransporte): void;
}

/**
 * La conexión de un espectador (el admin que mira una sala). Solo lee: no tiene `enviar` ni `unirse`, así que desde aquí no
 * hay forma de mandar un comando (el servidor tampoco lo acepta, R-ADM-25).
 */
export interface FuenteDeEspectador {
  conectar(oyente: OyenteDeEspectador): Promise<void>;
  /** Se vuelve a llamar al reconectar y cuando aparece otra partida en la sala. Rechaza con `ErrorDelServidor` (`NoPermitido`, `NoEncontrada`). */
  espiar(salaId: string): Promise<RespuestaDeEspiar>;
  desconectar(): Promise<void>;
}

export const FUENTE_ESPECTADOR = new InjectionToken<FuenteDeEspectador>('FuenteDeEspectador', {
  providedIn: 'root',
  factory: () => (esModoDemo() ? new FuenteEspectadorDemo() : new FuenteEspectadorSignalR()),
});

export class FuenteEspectadorSignalR implements FuenteDeEspectador {
  private conexion: HubConnection | null = null;
  private oyente: OyenteDeEspectador | null = null;
  private cerrada = false;

  constructor(private readonly crear: () => HubConnection = crearConexion) {}

  async conectar(oyente: OyenteDeEspectador): Promise<void> {
    this.oyente = oyente;
    const conexion = this.crear();
    this.conexion = conexion;
    conexion.on('Vista', (sobre: SobreVista) => this.oyente?.vista(sobre));
    conexion.onreconnecting(() => this.oyente?.estado('reconectando'));
    conexion.onreconnected(() => this.oyente?.estado('conectado'));
    conexion.onclose(() => {
      if (!this.cerrada) {
        this.oyente?.estado('reconectando');
        void this.arrancar(0);
      }
    });
    oyente.estado('conectando');
    await this.arrancar(0);
  }

  espiar(salaId: string): Promise<RespuestaDeEspiar> {
    if (!this.conexion) throw new Error('Llama conectar() primero');
    return this.conexion.invoke<RespuestaDeEspiar>('Espiar', salaId).catch((e: unknown) => Promise.reject(traducirError(e)));
  }

  async desconectar(): Promise<void> {
    this.cerrada = true;
    await this.conexion?.stop();
  }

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
    .withUrl(`/hub/juego?instancia=${instanciaDeEsteCelular()}`)
    .withAutomaticReconnect({ nextRetryDelayInMilliseconds: (c) => esperaReintento(c.previousRetryCount) })
    .configureLogging(LogLevel.Warning)
    .build();
}

/** Modo demostración: no hay servidor, así que no hay partida que mirar. */
class FuenteEspectadorDemo implements FuenteDeEspectador {
  async conectar(oyente: OyenteDeEspectador): Promise<void> {
    oyente.estado('conectado');
  }

  espiar = async (salaId: string): Promise<RespuestaDeEspiar> => ({ salaId, partidaId: null, tablero: null, staff: null, presentador: null });

  async desconectar(): Promise<void> {
    /* nada que cerrar */
  }
}
