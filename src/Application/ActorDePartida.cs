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

    public ActorDePartida(EstadoPartida estado, long version, bool transitorio = false)
    {
        EsTransitorio = transitorio;
        PartidaId = estado.PartidaId;
        Estado = estado;
        Version = version;
        _bucle = Task.Run(BucleAsync);
    }

    public string PartidaId { get; }

    /// <summary>Actor de una sola consulta (partida terminada): no está en el diccionario y se desecha al terminar.</summary>
    public bool EsTransitorio { get; }

    /// <summary>Último estado confirmado (guardado en el log). Solo lo cambia el bucle del actor.</summary>
    public EstadoPartida Estado { get; set; }

    /// <summary>Eventos guardados en el log de esta partida.</summary>
    public long Version { get; set; }

    /// <summary>Resultados que se recuerdan en memoria. Los aceptados más viejos se siguen reconociendo por el log.</summary>
    public const int ResultadosEnMemoria = 1000;

    private readonly Dictionary<Guid, ResultadoComando> _resultados = [];
    private readonly Queue<Guid> _ordenDeResultados = new();

    /// <summary>Resultados ya entregados por commandId (idempotencia, ADR 0010). Solo se toca dentro del bucle.</summary>
    public IReadOnlyDictionary<Guid, ResultadoComando> Resultados => _resultados;

    /// <summary>Guarda el resultado de un commandId; conserva solo los últimos <see cref="ResultadosEnMemoria"/>.</summary>
    public ResultadoComando Recordar(Guid commandId, ResultadoComando resultado)
    {
        if (_resultados.TryAdd(commandId, resultado))
        {
            _ordenDeResultados.Enqueue(commandId);
            while (_ordenDeResultados.Count > ResultadosEnMemoria)
            {
                _resultados.Remove(_ordenDeResultados.Dequeue());
            }
        }

        return resultado;
    }

    /// <summary>Encola un trabajo y espera su resultado. Una vez encolado, el trabajo corre aunque se cancele la espera.</summary>
    public async Task<T> EjecutarAsync<T>(Func<Task<T>> trabajo, CancellationToken ct)
    {
        var tcs = new TaskCompletionSource<T>(TaskCreationOptions.RunContinuationsAsynchronously);
        try
        {
            await _buzon.Writer.WriteAsync(
                async () =>
                {
                    try
                    {
                        // Lo que quedó en cola cuando el actor se retiró no corre sobre un estado viejo.
                        tcs.TrySetResult(Retirado ? throw new ActorRetiradoException() : await trabajo());
                    }
#pragma warning disable CA1031 // El error se entrega a quien encoló; el bucle debe seguir vivo.
                    catch (Exception ex)
#pragma warning restore CA1031
                    {
                        tcs.TrySetException(ex);
                    }
                },
                ct);
        }
        catch (ChannelClosedException)
        {
            throw new ActorRetiradoException();
        }

        return await tcs.Task.WaitAsync(ct);
    }

    /// <summary>El actor ya no representa a la partida (conflicto, falla al recuperar o partida terminada).</summary>
    public bool Retirado { get; private set; }

    /// <summary>Lo saca de servicio: no acepta más trabajo y lo que esté en cola falla con <see cref="ActorRetiradoException"/>.
    /// Se puede llamar desde el propio bucle; el bucle termina solo.</summary>
    public void Retirar()
    {
        Retirado = true;
        _buzon.Writer.TryComplete();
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

/// <summary>El actor se retiró; quien lo usaba debe pedir uno nuevo (se reconstruye desde el log).</summary>
internal sealed class ActorRetiradoException() : InvalidOperationException("El actor de la partida se retiró");
