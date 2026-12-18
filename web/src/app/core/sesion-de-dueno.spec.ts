import { TestBed } from '@angular/core/testing';
import { API_CUENTAS, ApiCuentas, ResultadoCuenta } from './api-cuentas';
import { API_JUEGO, ApiJuego, ApiHttp, Sesion } from './api-juego';

describe('Sesión de quien organiza con su cuenta (ADR 0018)', () => {
  beforeEach(() => sessionStorage.clear());

  function sesion(entrarASala: ResultadoCuenta, juego: Partial<ApiJuego> = {}) {
    TestBed.configureTestingModule({
      providers: [
        { provide: API_JUEGO, useValue: juego },
        { provide: API_CUENTAS, useValue: { entrarASala: async () => entrarASala } as Partial<ApiCuentas> },
      ],
    });
    return TestBed.inject(Sesion);
  }

  it('al entrar a su sala queda como árbitro dueño: invita, pero no edita las preguntas del servidor', async () => {
    const s = sesion('ok');
    expect(await s.entrarComoDueno()).toBe('ok');

    expect(s.tiene('Staff')).toBe(true);
    expect(s.dueno()).toBe(true);
    expect(s.deSala()).toBe(false);
    expect(s.puedeVerPreguntas()).toBe(false);
  });

  it('si el servidor no lo deja, no queda marcada ninguna sesión', async () => {
    const s = sesion('incorrecto');
    expect(await s.entrarComoDueno()).toBe('incorrecto');

    expect(s.tiene('Staff')).toBe(false);
    expect(s.dueno()).toBe(false);
  });

  it('entrar después con el PIN o con salir quita la marca de dueño', async () => {
    const s = sesion('ok', { entrar: async () => 'ok', salir: async () => undefined });
    await s.entrarComoDueno();
    await s.entrar('Staff', '2412');
    expect(s.dueno()).toBe(false);
    expect(s.puedeVerPreguntas()).toBe(true);

    await s.entrarComoDueno();
    await s.salir();
    expect(s.dueno()).toBe(false);
    expect(s.tiene('Staff')).toBe(false);
  });
});

describe('Códigos para invitar según quién pide (ApiHttp)', () => {
  beforeEach(() => sessionStorage.clear());

  function api() {
    const llamadas: string[] = [];
    const f = (async (url: string) => {
      llamadas.push(url);
      return new Response(JSON.stringify({ arbitro: 'B9HW2C', presentador: 'M3XT8R' }));
    }) as typeof fetch;
    return { http: new ApiHttp(f), llamadas };
  }

  it('con el PIN pide los de la casa', async () => {
    const { http, llamadas } = api();
    await http.invitaciones();
    await http.cambiarCodigo('arbitro');
    expect(llamadas).toEqual(['/api/invitaciones', '/api/invitaciones/cambiar']);
  });

  it('quien entró con su cuenta pide los de su sala', async () => {
    sessionStorage.setItem('cc_sesion_dueno', '1');
    const { http, llamadas } = api();
    await http.invitaciones();
    await http.cambiarCodigo('presentador');
    expect(llamadas).toEqual(['/api/cuentas/sala', '/api/cuentas/sala/cambiar']);
  });
});
