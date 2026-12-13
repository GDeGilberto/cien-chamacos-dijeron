using CienChamacos.Api.Sesion;
using CienChamacos.Infrastructure;
using Microsoft.Extensions.Options;

namespace CienChamacos.Api.Partidas;

/// <summary>Frenos a la creación de partidas: una a la vez (para que el tope sea exacto) y un máximo por IP cada 10 minutos.</summary>
internal sealed class LimitesDeCreacion(TimeProvider tiempo, IOptions<OpcionesDelJuego> opciones) : IDisposable
{
    public static readonly TimeSpan Ventana = TimeSpan.FromMinutes(10);

    private readonly SemaphoreSlim _uno = new(1, 1);

    /// <summary>Null si <c>Juego:CreacionesPorIp</c> es 0.</summary>
    public LimitadorDePin? PorIp { get; } = opciones.Value.CreacionesPorIp > 0
        ? new LimitadorDePin(tiempo, opciones.Value.CreacionesPorIp, Ventana)
        : null;

    public async Task<IDisposable> EsperarTurnoAsync(CancellationToken ct)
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
