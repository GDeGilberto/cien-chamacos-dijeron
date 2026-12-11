import { TestBed } from '@angular/core/testing';
import { VistaTablero } from '../contratos';
import { PARTIDA_EJEMPLO, SimuladorJuego } from '../simulador/simulador';
import { detectarCues, segundoDeTic } from './cues';
import { ServicioSonido } from './servicio-sonido';
import { Sintetizador } from './sintetizador';

function vistaEn(pasos: number): VistaTablero {
  const sim = new SimuladorJuego();
  sim.crearPartida(PARTIDA_EJEMPLO, 'p1');
  sim.irAEscena(pasos);
  const v = sim.vista('Tablero').payload as VistaTablero;
  sim.cerrar();
  return v;
}

describe('detectarCues', () => {
  it('no suena nada sin vista anterior (primera carga o reconexión)', () => {
    expect(detectarCues(null, vistaEn(7))).toEqual([]);
    expect(detectarCues(vistaEn(7), null)).toEqual([]);
  });

  it('no suena nada si la vista no cambió', () => {
    expect(detectarCues(vistaEn(7), vistaEn(7))).toEqual([]);
  });

  it('suena el cobro al entrar al fin de ronda y la sirena al entrar al robo', () => {
    expect(detectarCues(vistaEn(13), vistaEn(14))).toContain('cobro');
    expect(detectarCues(vistaEn(12), vistaEn(13))).toContain('robo');
  });

  it('suena el buzzer cuando aparece un fallo nuevo (robo fallado o "No está"), y no al repetir el mismo id', () => {
    const base = vistaEn(7);
    const conFallo: VistaTablero = { ...base, fallo: { id: 5, tipo: 'Robo', equipo: 'B' } };
    expect(detectarCues(base, conFallo)).toContain('x');
    expect(detectarCues(conFallo, { ...conFallo })).not.toContain('x');
    expect(detectarCues(conFallo, { ...conFallo, fallo: { id: 6, tipo: 'CaraACara', equipo: 'A' } })).toContain('x');
  });

  it('suena el acierto cuando se revela una casilla en la ronda', () => {
    const base = vistaEn(7);
    const mas: VistaTablero = {
      ...base,
      casillas: base.casillas.map((c, i) =>
        i === base.casillas.findIndex((x) => !x.revelada)
          ? { ...c, revelada: true, texto: 'x', puntos: 5 }
          : c,
      ),
    };
    expect(detectarCues(base, mas)).toContain('acierto');
  });

  it('suena el buzzer cuando sube el contador de X, y no el acierto', () => {
    const base = vistaEn(7);
    const cues = detectarCues(base, { ...base, comun: { ...base.comun, xs: base.comun.xs + 1 } });
    expect(cues).toContain('x');
    expect(cues).not.toContain('acierto');
  });

  it('suena el aplauso al cobrar solo si cambió el marcador, y la pausa al pausar', () => {
    const base = vistaEn(13);
    const fin = vistaEn(14);
    const conPuntos = {
      ...fin,
      comun: { ...fin.comun, a: { ...fin.comun.a, puntos: base.comun.a.puntos + 10 } },
    };
    expect(detectarCues(base, conPuntos)).toContain('aplausos');
    expect(
      detectarCues(base, { ...fin, comun: { ...fin.comun, a: base.comun.a, b: base.comun.b } }),
    ).not.toContain('aplausos');
    expect(detectarCues(base, { ...base, comun: { ...base.comun, pausa: 'Operativa' } })).toContain(
      'pausa',
    );
  });

  it('suena el buzzer cuando un intento del cara a cara es "no está"', () => {
    const base = vistaEn(2);
    const intento = {
      equipo: 'A' as const,
      jugador: 'Luis',
      noEsta: true,
      numero: null,
      texto: null,
      puntos: null,
    };
    expect(
      detectarCues(base, {
        ...base,
        comun: { ...base.comun, intentos: [...base.comun.intentos, intento] },
      }),
    ).toContain('x');
  });

  it('no suena nada si es otra partida', () => {
    const base = vistaEn(13);
    const otra = { ...vistaEn(14), comun: { ...vistaEn(14).comun, partidaId: 'otra' } };
    expect(detectarCues(base, otra)).toEqual([]);
  });
});

describe('segundoDeTic', () => {
  it('marca 3, 2 y 1 en los últimos 3 s y nada fuera', () => {
    expect(segundoDeTic(3000)).toBe(3);
    expect(segundoDeTic(2500)).toBe(3);
    expect(segundoDeTic(2000)).toBe(2);
    expect(segundoDeTic(1)).toBe(1);
    expect(segundoDeTic(3001)).toBeNull();
    expect(segundoDeTic(0)).toBeNull();
    expect(segundoDeTic(null)).toBeNull();
  });
});

describe('ServicioSonido: vista completa tras reconectar', () => {
  it('no compara la vista de Unirse con la anterior: lo ocurrido en la caída no suena', () => {
    const base = vistaEn(13);
    const cobrada = vistaEn(14);
    const reproducir = (completa: boolean) => {
      const s = TestBed.inject(ServicioSonido);
      const spy = vi.spyOn((s as unknown as { motor: Sintetizador }).motor, 'reproducir').mockReturnValue(undefined);
      s.alVer(base);
      s.alVer(cobrada, completa);
      return spy;
    };
    // Sin la marca (vista normal) el cobro sí suena; con la marca de vista completa no.
    expect(reproducir(false)).toHaveBeenCalledWith('cobro', undefined);
    TestBed.resetTestingModule();
    expect(reproducir(true)).not.toHaveBeenCalled();
  });
});
