import { TestBed } from '@angular/core/testing';
import { VistaTablero } from '../contratos';
import { PARTIDA_EJEMPLO, SimuladorJuego } from '../simulador/simulador';
import { EstadoAvatar, ServicioSonido } from './servicio-sonido';
import { Sintetizador } from './sintetizador';

function vista(audio: VistaTablero['audio']): VistaTablero {
  const sim = new SimuladorJuego();
  sim.crearPartida(PARTIDA_EJEMPLO, 'p1');
  const v = { ...(sim.vista('Tablero').payload as VistaTablero), audio };
  sim.cerrar();
  return v;
}

describe('ServicioSonido: lo que fija el staff (D-41)', () => {
  it('aplica el audio del staff una vez por cambio y deja mover el volumen a mano entre cambios', () => {
    const s = TestBed.inject(ServicioSonido);
    s.alVer(vista({ volumen: 30, silenciado: true, musica: false, efectos: false }));
    expect(s.volumen()).toBeCloseTo(0.3);
    expect(s.silenciado()).toBe(true);
    expect(s.musica()).toBe(false);
    expect(s.efectos()).toBe(false);

    s.ajustarVolumen(0.9); // a mano en el tablero
    s.alVer(vista({ volumen: 30, silenciado: true, musica: false, efectos: false })); // misma orden del staff: no la repite
    expect(s.volumen()).toBeCloseTo(0.9);

    s.alVer(vista({ volumen: 50, silenciado: false, musica: true, efectos: true })); // otra orden: sí manda
    expect(s.volumen()).toBeCloseTo(0.5);
    expect(s.silenciado()).toBe(false);
  });

  it('sin audio del staff no toca las preferencias locales', () => {
    const s = TestBed.inject(ServicioSonido);
    const antes = s.volumen();
    s.alVer(vista(null));
    expect(s.volumen()).toBe(antes);
  });
});

describe('ServicioSonido: volumen de la música y suspensión del audio (D-51)', () => {
  it('el volumen de la música es independiente del de los efectos y el staff lo fija; sin el campo (servidor viejo) queda en 100', () => {
    const s = TestBed.inject(ServicioSonido);
    s.alVer(vista({ volumen: 30, silenciado: false, musica: true, efectos: true, volumenMusica: 45 }));
    expect(s.volumen()).toBeCloseTo(0.3);
    expect(s.volumenMusica()).toBeCloseTo(0.45);

    s.ajustarVolumenMusica(0.8); // a mano en el tablero: los efectos no se mueven
    expect(s.volumenMusica()).toBeCloseTo(0.8);
    expect(s.volumen()).toBeCloseTo(0.3);
    s.alVer(vista({ volumen: 30, silenciado: false, musica: true, efectos: true, volumenMusica: 45 })); // misma orden: no se repite
    expect(s.volumenMusica()).toBeCloseTo(0.8);

    s.alVer(vista({ volumen: 30, silenciado: false, musica: true, efectos: true })); // servidor viejo
    expect(s.volumenMusica()).toBe(1);
  });

  it('las preferencias guardadas antes de D-51 no traen volumen de música: queda en su base', () => {
    localStorage.setItem('ccd.sonido', JSON.stringify({ volumen: 0.4, silenciado: false, musica: true, efectos: true }));
    try {
      const s = TestBed.inject(ServicioSonido);
      expect(s.volumen()).toBeCloseTo(0.4);
      expect(s.volumenMusica()).toBe(1);
    } finally {
      localStorage.removeItem('ccd.sonido');
    }
  });

  it('si el navegador suspende el audio deja de estar listo y al reanudarse vuelve; al volver a la pestaña se revisa', () => {
    const s = TestBed.inject(ServicioSonido);
    const motor = (s as unknown as { motor: Sintetizador & { yaActivado?: boolean } }).motor;
    (s as unknown as { yaActivado: boolean }).yaActivado = true;
    s.listo.set(true);

    motor.alCambiarEstado!(false);
    expect(s.listo()).toBe(false);
    motor.alCambiarEstado!(true);
    expect(s.listo()).toBe(true);

    vi.spyOn(motor, 'corriendo').mockReturnValue(false);
    const reanudar = vi.spyOn(motor, 'reanudar').mockReturnValue(undefined);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(s.listo()).toBe(false);
    expect(reanudar).toHaveBeenCalled();
  });

  it('antes de activar por primera vez los cambios de estado del audio no lo dan por listo', () => {
    const s = TestBed.inject(ServicioSonido);
    const motor = (s as unknown as { motor: Sintetizador }).motor;
    motor.alCambiarEstado!(true);
    expect(s.listo()).toBe(false);
  });
});

describe('ServicioSonido.emocion', () => {
  function listo() {
    const s = TestBed.inject(ServicioSonido);
    const reproducir = vi.spyOn((s as unknown as { motor: Sintetizador }).motor, 'reproducir').mockReturnValue(undefined);
    s.listo.set(true);
    s.silenciado.set(false);
    s.efectos.set(true);
    s.volumen.set(0.7);
    return { s, reproducir };
  }

  const casos: [EstadoAvatar, string][] = [
    ['feliz', 'yuju'], ['celebra', 'yujuuu'], ['ay', 'ay'], ['triste', 'umm'],
    ['pensando', 'hmm'], ['ladron', 'jeje'], ['sorpresa', 'oh'], ['pausa', 'zzz'],
  ];

  for (const [estado, cue] of casos) {
    it(`'${estado}' dispara el cue '${cue}'`, () => {
      const { s, reproducir } = listo();
      s.emocion(estado);
      expect(reproducir).toHaveBeenCalledWith(cue, 1);
    });
  }

  it("'espera' no suena", () => {
    const { s, reproducir } = listo();
    s.emocion('espera');
    expect(reproducir).not.toHaveBeenCalled();
  });

  it('el silencio, los efectos apagados o el sonido sin activar lo bloquean', () => {
    const { s, reproducir } = listo();
    s.silenciado.set(true);
    s.emocion('feliz');
    s.silenciado.set(false);
    s.efectos.set(false);
    s.emocion('feliz');
    s.efectos.set(true);
    s.listo.set(false);
    s.emocion('feliz');
    expect(reproducir).not.toHaveBeenCalled();
  });

  it('el tono depende del avatar', () => {
    const { s, reproducir } = listo();
    s.emocion('feliz', 'estrella');
    s.emocion('feliz', 'pastilla');
    expect(reproducir).toHaveBeenNthCalledWith(1, 'yuju', 1.25);
    expect(reproducir).toHaveBeenNthCalledWith(2, 'yuju', 0.85);
  });
});
