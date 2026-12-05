import { ApiJuego, ResultadoPin } from '../api-juego';
import { PartidaNueva } from '../contratos';
import { SimuladorJuego } from './simulador';

/** PIN de las demos. Nunca es el del servidor real. */
export const PIN_DEMO = '1234';

export class ApiSimulada implements ApiJuego {
  constructor(private readonly simulador: SimuladorJuego) {}

  async entrar(_rol: 'Staff' | 'Presentador', pin: string): Promise<ResultadoPin> {
    return pin === PIN_DEMO ? 'ok' : 'incorrecto';
  }

  async salir(): Promise<void> {
    return;
  }

  async partidaActual(): Promise<string | null> {
    return this.simulador.partidaId;
  }

  async crearPartida(nueva: PartidaNueva): Promise<string> {
    return this.simulador.crearPartida(nueva);
  }
}
