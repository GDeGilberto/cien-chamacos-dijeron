import { ApiJuego, Invitaciones, EstadoDeVinculo, ResultadoCanje, ResultadoCodigo, ResultadoPin, ResultadoVinculo, VinculoNuevo } from '../api-juego';
import { PartidaNueva } from '../contratos';
import { CambioPregunta, ListaPreguntas, ModoImportacion, PreguntaEditada, ResultadoImportacion, ResultadoOrden } from '../preguntas';
import { SimuladorJuego } from './simulador';

/** PIN de las demos. Nunca es el del servidor real. */
export const PIN_DEMO = '1234';

export class ApiSimulada implements ApiJuego {
  constructor(private readonly simulador: SimuladorJuego) {}

  async entrar(_rol: 'Staff' | 'Presentador', pin: string): Promise<ResultadoPin> {
    return pin === PIN_DEMO ? 'ok' : 'incorrecto';
  }

  async entrarConCodigo(codigo: string): Promise<ResultadoCodigo> {
    if (codigo === 'DEMA22') return { rol: 'Staff' };
    return codigo === 'DEMP22' ? { rol: 'Presentador' } : 'incorrecto';
  }

  private consultas = 0;

  async pedirVinculo(): Promise<VinculoNuevo> {
    this.consultas = 0;
    return { numero: '4821', secreto: 'demo', venceEnSegundos: 300 };
  }

  /** En la demo no hay otro aparato que confirme: se conecta sola a la tercera consulta. */
  async canjearVinculo(): Promise<ResultadoCanje> {
    return ++this.consultas >= 3 ? 'listo' : 'pendiente';
  }

  /** En la demo la pantalla nunca pierde a su árbitro. */
  async estadoDeVinculo(): Promise<EstadoDeVinculo> {
    return { vinculada: true, arbitro: true };
  }

  async confirmarVinculo(numero: string): Promise<ResultadoVinculo> {
    return numero === '4821' ? 'ok' : 'noExiste';
  }

  async invitaciones(): Promise<Invitaciones> {
    return { arbitro: 'DEMA22', presentador: 'DEMP22' };
  }

  async cambiarCodigo(rol: 'arbitro' | 'presentador'): Promise<Invitaciones> {
    return rol === 'arbitro' ? { arbitro: 'DEMA23', presentador: 'DEMP22' } : { arbitro: 'DEMA22', presentador: 'DEMP23' };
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

  async preguntas(): Promise<ListaPreguntas> {
    return this.simulador.banco.listar();
  }

  async guardarPregunta(id: string | null, pregunta: PreguntaEditada): Promise<CambioPregunta> {
    return this.simulador.banco.guardar(id, pregunta);
  }

  async eliminarPregunta(id: string): Promise<CambioPregunta> {
    return this.simulador.banco.eliminar(id);
  }

  async importarPreguntas(csv: string, modo: ModoImportacion, aplicar: boolean): Promise<ResultadoImportacion> {
    return this.simulador.banco.importar(csv, modo, aplicar);
  }

  async exportarPreguntas(): Promise<string> {
    return this.simulador.banco.exportar();
  }

  async ordenarPreguntas(ids: string[]): Promise<ResultadoOrden> {
    return this.simulador.banco.ordenar(ids);
  }

  async revolverPreguntas(): Promise<ResultadoOrden> {
    return this.simulador.banco.revolver();
  }
}
