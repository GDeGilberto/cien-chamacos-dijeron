import { InjectionToken } from '@angular/core';
import { AvisoServidor, ResultadoComando, RolPantalla, SobreComando, SobreVista } from './contratos';

export type EstadoTransporte = 'desconectado' | 'conectando' | 'conectado' | 'reconectando';

/** R-SAL-13: cómo terminó la petición de entrar a un rol ocupado. */
export type ResultadoDeEntrada = 'Permitida' | 'Rechazada' | 'Vencida' | 'Cancelada';

/** R-SAL-13: otro celular quiere entrar al rol de este; `vence` es la hora del servidor (ISO) en que entra solo. */
export interface SolicitudDeEntrada {
  rol: 'Staff' | 'Presentador';
  vence: string;
}

/** R-SAL-13: lo que contesta `PedirEntrada`. */
export interface RespuestaDePedirEntrada {
  estado: 'Esperando' | 'Libre' | 'Ocupado';
  vence: string | null;
}

/** Lo que el transporte le avisa a quien lo usa. */
export interface OyenteDeVistas {
  vista(sobre: SobreVista): void;
  aviso(aviso: AvisoServidor): void;
  estado(estado: EstadoTransporte): void;
  /** Otro celular quiere el rol de este (R-SAL-13). */
  solicitud?(solicitud: SolicitudDeEntrada): void;
  /** El que pedía entrar se arrepintió. */
  solicitudCancelada?(): void;
  /** Cómo terminó mi petición de entrar. */
  entradaResuelta?(resultado: ResultadoDeEntrada): void;
  /** Otro celular tomó mi lugar. */
  desplazado?(): void;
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
  /** R-SAL-13: este celular quiere el rol ocupado por otro. El resultado llega por `entradaResuelta`. */
  pedirEntrada(rol: 'Staff' | 'Presentador'): Promise<RespuestaDePedirEntrada>;
  /** R-SAL-13: el que ocupa el rol deja entrar (`true`) o no al que lo pidió. */
  responderEntrada(permitir: boolean): Promise<void>;
  /** R-SAL-13: el que esperaba se arrepintió. */
  cancelarEntrada(): Promise<void>;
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
