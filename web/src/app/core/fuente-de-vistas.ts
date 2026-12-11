import { InjectionToken } from '@angular/core';
import { AvisoServidor, ResultadoComando, RolPantalla, SobreComando, SobreVista } from './contratos';

export type EstadoTransporte = 'desconectado' | 'conectando' | 'conectado' | 'reconectando';

/** Lo que el transporte le avisa a quien lo usa. */
export interface OyenteDeVistas {
  vista(sobre: SobreVista): void;
  aviso(aviso: AvisoServidor): void;
  estado(estado: EstadoTransporte): void;
}

/**
 * De dónde salen las vistas y a dónde van los comandos.
 * Dos implementaciones: SignalR (servidor real) y el simulador local (`?demo=1` y pruebas).
 */
export interface FuenteDeVistas {
  /** Abre la conexión y registra al oyente. Llamar una vez. */
  conectar(oyente: OyenteDeVistas): Promise<void>;
  /** `Unirse` del hub: devuelve la vista actual de ese rol. */
  unirse(partidaId: string, rol: RolPantalla): Promise<SobreVista>;
  /** `Enviar` del hub. Rechaza la promesa si la red falla (el llamador reintenta con el mismo commandId). */
  enviar(sobre: SobreComando): Promise<ResultadoComando>;
  /** El tablero avisa si ya activó el sonido (D-51); el staff lo ve en `VistaStaff.tablero`. Solo lo usa el tablero. */
  informarSonido(activo: boolean): Promise<void>;
  desconectar(): Promise<void>;
}

/**
 * Error que el servidor decidió (HubException), distinto de una caída de red.
 * `reintentable` solo cuando el servidor pide repetir con el mismo commandId.
 */
export class ErrorDelServidor extends Error {
  constructor(
    mensaje: string,
    readonly codigo: string | null,
    readonly reintentable: boolean,
  ) {
    super(mensaje);
    this.name = 'ErrorDelServidor';
  }
}

export const FUENTE_DE_VISTAS = new InjectionToken<FuenteDeVistas>('FuenteDeVistas');
