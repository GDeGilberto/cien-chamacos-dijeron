import { ErrorApi } from './preguntas';
import { duracionTexto, MusicaHttp, ordenarPistas, tamanoTexto, tematicasDe, urlDeArchivo } from './musica';
import { catalogoDeEjemplo, MusicaSimulada } from './simulador/musica-simulada';

const respuesta = (estado: number, cuerpo: unknown = {}) => new Response(JSON.stringify(cuerpo), { status: estado });

describe('musica', () => {
  it('urlDeArchivo: la de por defecto es estática y el resto sale del servidor', () => {
    expect(urlDeArchivo('deck-the-halls-dizzy-crow')).toBe('/musica/deck-the-halls.opus');
    expect(urlDeArchivo('nivel-uno')).toBe('/api/musica/nivel-uno/archivo');
  });

  it('da formato a duración y tamaño', () => {
    expect(duracionTexto(118)).toBe('1:58');
    expect(duracionTexto(65.4)).toBe('1:05');
    expect(tamanoTexto(2.4 * 1024 * 1024)).toBe('2,4 MB');
    expect(tamanoTexto(12 * 1024 * 1024)).toBe('12 MB');
  });

  it('ordena la de por defecto, luego las descargadas y luego el resto; y saca las temáticas', () => {
    const c = catalogoDeEjemplo();
    const o = ordenarPistas(c);
    expect(o[0].porDefecto).toBe(true);
    expect(o.slice(1).findIndex((p) => !p.descargada)).toBeGreaterThan(0);
    expect(tematicasDe(c)).toContain('Retro 8-bit');
  });
});

describe('MusicaHttp', () => {
  it('lista, descarga y borra con la cookie de sesión', async () => {
    const llamadas: [string, RequestInit][] = [];
    const f = (async (url: string, init: RequestInit) => {
      llamadas.push([url, init]);
      return init.method === 'DELETE' ? new Response(null, { status: 204 }) : respuesta(200, init.method === 'POST' ? { id: 'x' } : [{ id: 'x' }]);
    }) as unknown as typeof fetch;
    const api = new MusicaHttp(f);
    expect((await api.listar())[0].id).toBe('x');
    expect((await api.descargar('a b')).id).toBe('x');
    await api.borrar('x');
    expect(llamadas.map(([u, i]) => `${i.method ?? 'GET'} ${u}`)).toEqual(['GET /api/musica', 'POST /api/musica/a%20b/descargar', 'DELETE /api/musica/x']);
    expect(llamadas.every(([, i]) => i.credentials === 'same-origin')).toBe(true);
  });

  it('traduce los errores: el motivo del servidor, o uno en español por estado', async () => {
    const con = (estado: number, cuerpo?: unknown) => new MusicaHttp((async () => respuesta(estado, cuerpo)) as unknown as typeof fetch);
    await expect(con(502, { error: 'La fuente respondió 503' }).descargar('x')).rejects.toMatchObject({ estado: 502, message: 'La fuente respondió 503' });
    await expect(con(409).descargar('x')).rejects.toThrow('Esa canción ya se está descargando');
    await expect(con(404).descargar('x')).rejects.toThrow('ya no está en el catálogo');
    await expect(con(401).descargar('x')).rejects.toThrow('entrar como árbitro');
    const sinRed = new MusicaHttp((async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch);
    await expect(sinRed.listar()).rejects.toBeInstanceOf(ErrorApi);
    await expect(sinRed.listar()).rejects.toThrow('Sin respuesta del servidor');
  });
});

describe('MusicaSimulada', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('descarga con retraso, rechaza una segunda descarga a la vez y falla la primera vez si se pide', async () => {
    const api = new MusicaSimulada({ descargaMs: 1000, fallaLaPrimera: ['nivel-uno'] });
    const l = api.listar();
    await vi.advanceTimersByTimeAsync(200);
    expect((await l).find((p) => p.id === 'nivel-uno')!.descargada).toBe(false);

    const uno = api.descargar('feria-de-pueblo');
    await expect(api.descargar('feria-de-pueblo')).rejects.toMatchObject({ estado: 409 });
    await vi.advanceTimersByTimeAsync(1000);
    expect((await uno).descargada).toBe(true);

    const falla = api.descargar('nivel-uno');
    const visto = expect(falla).rejects.toMatchObject({ estado: 502 });
    await vi.advanceTimersByTimeAsync(1000);
    await visto;
    const bien = api.descargar('nivel-uno');
    await vi.advanceTimersByTimeAsync(1000);
    expect((await bien).descargada).toBe(true);
    await expect(api.descargar('no-existe')).rejects.toMatchObject({ estado: 404 });
  });
});
