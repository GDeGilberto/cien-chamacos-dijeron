using System.Threading.Channels;
using CienChamacos.Domain;

namespace CienChamacos.Application;

/// <summary>
/// Actor de una partida (ADR 0002): un <see cref="Channel{T}"/> acotado con un solo consumidor.
/// Todo lo que cambia la partida corre aquí, de uno en uno y en orden de llegada.
/// </summary>
internal sealed class ActorDePartida : IAsyncDisposable
{
    /// <summary>Trabajos en espera antes de que <c>EjecutarAsync</c> tenga que esperar lugar.</summary>
    public const int Capacidad = 256;

    private readonly Channel<Func<Task>> _buzon = Channel.CreateBounded<Func<Task>>(
        new BoundedChannelOptions(Capacidad)
        {
            SingleReader = true,
            SingleWriter = false,
            FullMode = BoundedChannelFullMode.Wait,
        });

    private readonly Task _bucle;

    public ActorDePartida(EstadoPartida estado, long version)
    {
        PartidaId = estado.PartidaId;
        Estado = estado;
        Version = version;
        _bucle = Task.Run(BucleAsync);
    }

    public string PartidaId { get; }

    /// <summary>Último estado confirmado (guardado en el log). Solo lo cambia el bucle del actor.</summary>
    public EstadoPartida Estado { get; set; }

    /// <summary>Eventos guardados en el log de esta partida.</summary>
    public long Version { get; set; }

    /// <summary>Resultados ya entregados por commandId (idempotencia, ADR 0010). Solo se toca dentro del bucle.</summary>
    public Dictionary<Guid, ResultadoComando> Resultados { get; } = [];

    /// <summary>Encola un trabajo y espera su resultado. Una vez encolado, el trabajo corre aunque se cancele la espera.</summary>
    public async Task<T> EjecutarAsync<T>(Func<Task<T>> trabajo, CancellationToken ct)
    {
        var tcs = new TaskCompletionSource<T>(TaskCreationOptions.RunContinuationsAsynchronously);
        await _buzon.Writer.WriteAsync(
            async () =>
            {
                try
                {
                    tcs.TrySetResult(await trabajo());
                }
#pragma warning disable CA1031 // El error se entrega a quien encoló; el bucle debe seguir vivo.
                catch (Exception ex)
#pragma warning restore CA1031
                {
                    tcs.TrySetException(ex);
                }
            },
            ct);
        return await tcs.Task.WaitAsync(ct);
    }

    private async Task BucleAsync()
    {
        await foreach (var trabajo in _buzon.Reader.ReadAllAsync())
        {
            await trabajo();
        }
    }

    public async ValueTask DisposeAsync()
    {
        _buzon.Writer.TryComplete();
        await _bucle;
    }
}
