import { InjectionToken } from '@angular/core';
import { AvisoServidor, ResultadoComando, RolPantalla, SobreComando, SobreVista } from './contratos';

export type EstadoTransporte = 'desconectado' | 'conectando' | 'conectado' | 'reconectando';

/** R-SAL-13: cómo terminó la petición de entrar a un rol ocupado. */
export type ResultadoDeEntrada = 'Permitida' | 'Rechazada' | 'Vencida' | 'Cancelada' | 'Desplazada';

/** R-SAL-14: por qué dejó de ser titular este celular. `Cedio`: dijo «dejar entrar». `Organizador`: lo tomó el dueño de la cuenta. */
/** `Pantalla`: otra pantalla grande se abrió en la misma sala y reemplazó a esta (R-SAL-15). */
export type MotivoDeDesplazo = 'Cedio' | 'Organizador' | 'Pantalla';

/** R-SAL-13: otro celular quiere entrar al rol de este; `vence` es la hora del servidor (ISO) en que entra solo. */
export interface SolicitudDeEntrada {
  rol: 'Staff' | 'Presentador';
  vence: string;
}

/** R-SAL-13: lo que contesta `PedirEntrada`. */
export interface RespuestaDePedirEntrada {
  estado: 'Esperando' | 'Libre' | 'Ocupado' | 'Desalojado' | 'NoAtiende';
  vence: string | null;
  /** R-SAL-14: quien pregunta es el dueño de la cuenta y puede tomar el control. Ausente en servidores anteriores. */
  puedeTomar?: boolean;
}

/** R-SAL-14: lo que contesta `TomarControl`. */
export interface RespuestaDeTomarControl {
  estado: 'Tomado' | 'NoEsDueno';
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
  /** Otro celular tomó mi lugar (o lo tomó el organizador, R-SAL-14). */
  desplazado?(motivo: MotivoDeDesplazo): void;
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
  /** R-SAL-16: el titular activa o apaga «No molestar 10 min»; `hasta` es cuándo termina (hora del servidor) o null si quedó apagado. */
  noMolestar(rol: 'Staff' | 'Presentador', activo: boolean): Promise<{ activo: boolean; hasta: string | null }>;
  /** R-SAL-13: el que ocupa el rol deja entrar (`true`) o no al que lo pidió. */
  responderEntrada(permitir: boolean): Promise<void>;
  /** R-SAL-13: el que esperaba se arrepintió. */
  cancelarEntrada(): Promise<void>;
  /** R-SAL-14: el dueño de la cuenta toma el rol sin pedir permiso. Si contesta `Tomado`, sigue `unirse`. */
  tomarControl(rol: 'Staff' | 'Presentador'): Promise<RespuestaDeTomarControl>;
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
