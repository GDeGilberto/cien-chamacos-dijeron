import { ErrorDelServidor } from './fuente-de-vistas';
import { esperaReintento, traducirError } from './fuente-signalr';

describe('FuenteSignalR', () => {
  it('distingue un HubException (decisión del servidor) de una caída de red', () => {
    const e = traducirError(new Error("An unexpected error occurred invoking 'Unirse' on the server. HubException: NoPermitido: inicia sesión"));
    expect(e).toBeInstanceOf(ErrorDelServidor);
    expect((e as ErrorDelServidor).codigo).toBe('NoPermitido');
    expect((e as ErrorDelServidor).reintentable).toBe(false);
    const guardar = traducirError(new Error('HubException: No se pudo guardar. Intenta otra vez con el mismo commandId.'));
    expect((guardar as ErrorDelServidor).reintentable).toBe(true);
    const red = new Error('Invocation canceled due to the underlying connection being closed.');
    expect(traducirError(red)).toBe(red);
  });

  it('reconecta con esperas crecientes', () => {
    expect([0, 1, 2, 3, 9].map(esperaReintento)).toEqual([500, 1000, 2000, 3000, 3000]);
  });
});
