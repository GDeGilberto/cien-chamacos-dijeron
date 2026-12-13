namespace CienChamacos.Api.Partidas;

/// <summary>Crea de una en una, para que el tope de partidas activas sea exacto.</summary>
internal sealed class TurnoDeCreacion : IDisposable
{
    private readonly SemaphoreSlim _uno = new(1, 1);

    public async Task<IDisposable> EsperarAsync(CancellationToken ct)
    {
        await _uno.WaitAsync(ct);
        return new Turno(_uno);
    }

    public void Dispose() => _uno.Dispose();

    private sealed class Turno(SemaphoreSlim semaforo) : IDisposable
    {
        public void Dispose() => semaforo.Release();
    }
}
