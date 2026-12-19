import { consumirTomaPendiente, entrarComoAdminEnSala, marcarTomaPendiente } from './toma-pendiente';

describe('toma pendiente (R-ADM-22)', () => {
  beforeEach(() => sessionStorage.clear());

  it('vale una vez y para el rol marcado', () => {
    marcarTomaPendiente('Staff', 1000);
    expect(consumirTomaPendiente('Presentador', 2000)).toBe(false);
    marcarTomaPendiente('Staff', 1000);
    expect(consumirTomaPendiente('Staff', 2000)).toBe(true);
    expect(consumirTomaPendiente('Staff', 2000)).toBe(false);
  });

  it('caduca a los 60 s', () => {
    marcarTomaPendiente('Staff', 1000);
    expect(consumirTomaPendiente('Staff', 1000 + 61_000)).toBe(false);
  });

  it('un valor roto no toma nada', () => {
    sessionStorage.setItem('cc_toma_pendiente', 'no-es-json');
    expect(consumirTomaPendiente('Staff')).toBe(false);
  });
});

describe('entrarComoAdminEnSala (R-ADM-22)', () => {
  it('deja la pestaña como sesión de sala del rol, sin ser dueño, y con la toma pendiente', () => {
    sessionStorage.clear();
    sessionStorage.setItem('cc_sesion_dueno', '1');
    sessionStorage.setItem('cc_sesion_Presentador', '1');
    entrarComoAdminEnSala('Staff');
    expect(sessionStorage.getItem('cc_sesion_dueno')).toBeNull();
    expect(sessionStorage.getItem('cc_sesion_Presentador')).toBeNull();
    expect(sessionStorage.getItem('cc_sesion_Staff')).toBe('1');
    expect(sessionStorage.getItem('cc_sesion_sala')).toBe('1');
    expect(consumirTomaPendiente('Staff')).toBe(true);
  });
});
