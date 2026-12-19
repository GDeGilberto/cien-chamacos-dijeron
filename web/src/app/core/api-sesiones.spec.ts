import { ApiSesionesHttp, jugandoEnSuSala, SalaEnLinea, SinAccesoError } from './api-sesiones';

const respuesta = (estado: number, cuerpo?: unknown) => ({ ok: estado >= 200 && estado < 300, status: estado, json: async () => cuerpo }) as Response;
const api = (estado: number, cuerpo?: unknown) => {
  const f = vi.fn(async () => respuesta(estado, cuerpo));
  return { api: new ApiSesionesHttp(f as unknown as typeof fetch), f };
};

describe('ApiSesionesHttp', () => {
  it('listar devuelve las salas; 401 y 403 son «sin acceso»; otro error es un Error', async () => {
    expect(await api(200, { salas: [{ id: 's1' }] }).api.listar()).toEqual([{ id: 's1' }]);
    await expect(api(401).api.listar()).rejects.toBeInstanceOf(SinAccesoError);
    await expect(api(403).api.listar()).rejects.toBeInstanceOf(SinAccesoError);
    await expect(api(500).api.listar()).rejects.toThrow();
  });

  it('detalle: 404 es null y 403 es «sin acceso»', async () => {
    expect(await api(404).api.detalle('x')).toBeNull();
    await expect(api(403).api.detalle('x')).rejects.toBeInstanceOf(SinAccesoError);
    expect(await api(200, { id: 'x' }).api.detalle('x')).toEqual({ id: 'x' });
  });

  it('las acciones mapean el estado: 400 o 403 con error=contrasena es contraseña mala; cualquier otro 403 es sin permiso', async () => {
    expect(await api(204).api.cerrarSala('s', 'Clave1')).toBe('ok');
    expect(await api(403, { error: 'contrasena' }).api.cerrarSala('s', 'mala')).toBe('contrasena');
    expect(await api(400, { error: 'contrasena' }).api.cerrarSala('s', 'mala')).toBe('contrasena'); // R-ADM-11: la contraseña mala es 400
    expect(await api(403).api.cerrarSala('s', 'x')).toBe('sinPermiso');
    expect(await api(401).api.terminarPartida('s', 'x')).toBe('sinPermiso');
    expect(await api(404).api.terminarPartida('s', 'x')).toBe('noExiste');
    expect(await api(409, { error: 'sin-partida' }).api.terminarPartida('s', 'x')).toBe('sinPartida');
    expect(await api(400).api.tomar('s', 'arbitro')).toBe('invalido');
    expect(await api(500).api.desconectar('s')).toBe('error');
  });

  it('manda la contraseña en el cuerpo y el rol en la URL de tomar', async () => {
    const { api: a, f } = api(204);
    await a.cerrarSala('sala 1', 'Clave12345');
    await a.tomar('sala 1', 'presentador');
    const [urlCerrar, opcionesCerrar] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(urlCerrar).toBe('/api/admin/sesiones/sala%201/cerrar');
    expect(JSON.parse(opcionesCerrar.body as string)).toEqual({ contrasena: 'Clave12345' });
    expect((f.mock.calls[1] as unknown as [string])[0]).toBe('/api/admin/sesiones/sala%201/tomar?rol=presentador');
  });

  it('una caída de red en una acción es «error», no una excepción', async () => {
    const f = vi.fn(async () => {
      throw new Error('offline');
    });
    expect(await new ApiSesionesHttp(f as unknown as typeof fetch).cambiarCodigos('s')).toBe('error');
  });

  it('jugandoEnSuSala: solo si la sala propia (distinta de la que se toma) tiene a alguien conectado', () => {
    const sala = (id: string, tuya: boolean, arbitro: boolean, presentador = false) => ({ id, tuya, arbitro, presentador }) as SalaEnLinea;
    expect(jugandoEnSuSala([sala('a', false, true), sala('b', true, true)], 'a')).toBe(true);
    expect(jugandoEnSuSala([sala('b', true, true)], 'b')).toBe(false);
    expect(jugandoEnSuSala([sala('b', true, false)], 'a')).toBe(false);
    expect(jugandoEnSuSala([sala('a', false, true)], 'z')).toBe(false);
  });
});
