import { TestBed } from '@angular/core/testing';
import { ConexionJuego } from './conexion-juego';
import { ResultadoComando, SobreComando, SobreVista, VistaStaff } from './contratos';
import { EstadoTransporte, FUENTE_DE_VISTAS, FuenteDeVistas, OyenteDeVistas } from './fuente-de-vistas';

function vistaStaff(seq: number, turnoId = seq, partidaId = 'p1'): SobreVista {
  const equipo = { nombre: 'X', puntos: 0, enControl: false, jugadorEnTurno: null };
  const payload: VistaStaff = {
    comun: {
      partidaId, fase: 'Control', ronda: null, a: equipo, b: equipo, banco: 0, xs: 0, reloj: null,
      pausa: null, ganador: null, primeroEnCara: null, turnoId,
    },
    pregunta: null, casillas: [], comandosPermitidos: ['MarcarX'], puedeDeshacer: false, ultimaAccion: null, aviso: null,
    preguntasLibres: [],
  };
  return { tipo: 'Staff', epoca: 'e1', seq, payload };
}

const ACEPTADO: ResultadoComando = { aceptado: true, rechazo: null, version: 1 };

class FuenteFalsa implements FuenteDeVistas {
  oyente!: OyenteDeVistas;
  enviados: SobreComando[] = [];
  respuestas: (() => Promise<ResultadoComando>)[] = [];
  unirseDevuelve: SobreVista = vistaStaff(1);
  unidos = 0;

  async conectar(o: OyenteDeVistas) {
    this.oyente = o;
    o.estado('conectado');
  }
  async unirse() {
    this.unidos++;
    return this.unirseDevuelve;
  }
  enviar(sobre: SobreComando) {
    this.enviados.push(sobre);
    const r = this.respuestas.shift();
    return r ? r() : Promise.resolve(ACEPTADO);
  }
  async desconectar() {
    return;
  }
  estado(e: EstadoTransporte) {
    this.oyente.estado(e);
  }
}

describe('ConexionJuego', () => {
  let fuente: FuenteFalsa;
  let conexion: ConexionJuego;

  beforeEach(async () => {
    fuente = new FuenteFalsa();
    TestBed.configureTestingModule({ providers: [ConexionJuego, { provide: FUENTE_DE_VISTAS, useValue: fuente }] });
    conexion = TestBed.inject(ConexionJuego);
    await conexion.iniciar('Staff', 'p1');
  });

  it('se une y guarda la vista completa', () => {
    expect(fuente.unidos).toBe(1);
    expect(conexion.seq()).toBe(1);
    expect(conexion.bloqueado()).toBe(false);
  });

  it('descarta vistas con seq menor o igual al último', () => {
    expect(conexion.recibir(vistaStaff(5))).toBe(true);
    expect(conexion.recibir(vistaStaff(5))).toBe(false);
    expect(conexion.recibir(vistaStaff(3))).toBe(false);
    expect(conexion.seq()).toBe(5);
  });

  it('con otra época (el servidor reinició) reinicia el seq y acepta la vista', () => {
    conexion.recibir(vistaStaff(50));
    expect(conexion.recibir({ ...vistaStaff(2), epoca: 'e2' })).toBe(true);
    expect(conexion.seq()).toBe(2);
    expect(conexion.recibir({ ...vistaStaff(2), epoca: 'e2' })).toBe(false);
    expect(conexion.recibir({ ...vistaStaff(3), epoca: 'e2' })).toBe(true);
  });

  it('la vista de Unirse siempre reemplaza a la actual', () => {
    conexion.recibir(vistaStaff(9));
    expect(conexion.recibir(vistaStaff(4), true)).toBe(true);
    expect(conexion.seq()).toBe(4);
  });

  it('ignora vistas de otro rol o de otra partida', () => {
    expect(conexion.recibir({ ...vistaStaff(9), tipo: 'Tablero' } as SobreVista)).toBe(false);
    expect(conexion.recibir(vistaStaff(9, 9, 'otra'))).toBe(false);
  });

  it('manda el turnoId de la última vista y un commandId nuevo', async () => {
    conexion.recibir(vistaStaff(2, 42));
    await conexion.enviar('MarcarX', {});
    const [sobre] = fuente.enviados;
    expect(sobre.turnoId).toBe(42);
    expect(sobre.commandId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('reintenta con el mismo commandId si la red falla', async () => {
    fuente.respuestas = [() => Promise.reject(new Error('red')), () => Promise.resolve(ACEPTADO)];
    const r = await conexion.enviar('MarcarX', {});
    expect(r?.aceptado).toBe(true);
    expect(fuente.enviados).toHaveLength(2);
    expect(fuente.enviados[0].commandId).toBe(fuente.enviados[1].commandId);
  });

  it('no manda otro comando mientras uno espera respuesta (sin UI optimista)', async () => {
    let resolver!: (r: ResultadoComando) => void;
    fuente.respuestas = [() => new Promise((r) => (resolver = r))];
    const primero = conexion.enviar('MarcarX', {});
    expect(conexion.pendiente()?.tipo).toBe('MarcarX');
    expect(await conexion.enviar('MarcarX', {})).toBeNull();
    resolver(ACEPTADO);
    await primero;
    expect(conexion.pendiente()).toBeNull();
    expect(fuente.enviados).toHaveLength(1);
  });

  it('al rechazar muestra "Esa acción ya no aplica"', async () => {
    fuente.respuestas = [() => Promise.resolve({ aceptado: false, rechazo: { codigo: 'TurnoObsoleto', mensaje: '' }, version: 1 })];
    await conexion.enviar('MarcarX', {});
    expect(conexion.aviso()?.titulo).toBe('ESA ACCIÓN YA NO APLICA');
  });

  it('al reconectar bloquea los botones hasta recibir la vista de Unirse', async () => {
    fuente.estado('reconectando');
    expect(conexion.bloqueado()).toBe(true);
    expect(conexion.reconectando()).toBe(true);
    expect(await conexion.enviar('MarcarX', {})).toBeNull();

    fuente.unirseDevuelve = vistaStaff(7);
    fuente.estado('conectado');
    await vi.waitFor(() => expect(conexion.bloqueado()).toBe(false));
    expect(fuente.unidos).toBe(2);
    expect(conexion.seq()).toBe(7);
  });
});

describe('ConexionJuego en el tablero', () => {
  it('el aviso de Deshacer no nombra la respuesta', async () => {
    const fuente = new FuenteFalsa();
    fuente.unirseDevuelve = { ...vistaStaff(1), tipo: 'Tablero' } as SobreVista;
    TestBed.configureTestingModule({ providers: [ConexionJuego, { provide: FUENTE_DE_VISTAS, useValue: fuente }] });
    const conexion = TestBed.inject(ConexionJuego);
    await conexion.iniciar('Tablero', 'p1');
    fuente.oyente.aviso({ tipo: 'Deshacer', texto: 'Se deshizo: Reveló PONCHE +24' });
    expect(conexion.aviso()?.titulo).toBe('Se deshizo la última acción');
  });
});
