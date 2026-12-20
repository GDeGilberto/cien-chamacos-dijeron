using System.Collections.Concurrent;
using CienChamacos.Application;
using CienChamacos.Domain;

namespace CienChamacos.Pruebas.Falsos;

/// <summary>Anota en orden lo que hacen los puertos, para verificar guardar → relojes → publicar.</summary>
public sealed class Bitacora
{
    private readonly ConcurrentQueue<string> _pasos = new();

    public IReadOnlyList<string> Pasos => [.. _pasos];

    public void Anotar(string paso) => _pasos.Enqueue(paso);
}

public sealed class LogEnMemoria(Bitacora? bitacora = null) : ILogDeEventos
{
    private readonly Lock _candado = new();
    private readonly Dictionary<string, (ConfigPartida Config, IReadOnlyList<Pregunta> Preguntas, List<EventoJuego> Eventos, Fase Fase)> _partidas = [];

    public bool FallarAlAgregar { get; set; }

    public IReadOnlyList<EventoJuego> Eventos(string partidaId)
    {
        lock (_candado)
        {
            return [.. _partidas[partidaId].Eventos];
        }
    }

    private readonly Dictionary<string, string> _salas = [];

    public Task<string?> SalaDeAsync(string partidaId, CancellationToken ct)
    {
        lock (_candado)
        {
            return Task.FromResult(_salas.GetValueOrDefault(partidaId));
        }
    }

    public async Task<IReadOnlyList<string>> PartidasActivasDeAsync(string? salaId, CancellationToken ct)
    {
        var activas = await PartidasActivasAsync(ct);
        lock (_candado)
        {
            return [.. activas.Where(id => _salas.GetValueOrDefault(id) == salaId)];
        }
    }

    public Task CrearPartidaAsync(string partidaId, ConfigPartida config, IReadOnlyList<Pregunta> preguntas, CancellationToken ct, string? salaId = null)
    {
        lock (_candado)
        {
            if (salaId is not null)
            {
                _salas.Add(partidaId, salaId);
            }

            _partidas.Add(partidaId, (config, preguntas, [], Fase.Preparando));
        }

        return Task.CompletedTask;
    }

    public Task AgregarAsync(string partidaId, long versionEsperada, IReadOnlyList<EventoJuego> eventos, Fase fase, CancellationToken ct)
    {
        if (FallarAlAgregar)
        {
            throw new IOException("disco lleno (simulado)");
        }

        lock (_candado)
        {
            var partida = _partidas[partidaId];
            if (partida.Eventos.Count != versionEsperada)
            {
                throw new ConflictoDeVersionException(partidaId, versionEsperada, partida.Eventos.Count);
            }

            partida.Eventos.AddRange(eventos);
            _partidas[partidaId] = partida with { Fase = fase };
        }

        bitacora?.Anotar("guardar");
        return Task.CompletedTask;
    }

    public Task<PartidaGuardada?> LeerAsync(string partidaId, CancellationToken ct)
    {
        lock (_candado)
        {
            return Task.FromResult(_partidas.TryGetValue(partidaId, out var p)
                ? new PartidaGuardada(partidaId, p.Config, p.Preguntas, [.. p.Eventos])
                : null);
        }
    }

    public Task<IReadOnlyList<string>> PartidasActivasAsync(CancellationToken ct)
    {
        lock (_candado)
        {
            IReadOnlyList<string> activas = [.. _partidas.Where(p => p.Value.Fase is not (Fase.Terminada or Fase.Abandonada)).Select(p => p.Key)];
            return Task.FromResult(activas);
        }
    }

    public Task<IReadOnlyList<string>> PartidasSinActividadAsync(DateTimeOffset limite, CancellationToken ct) =>
        Task.FromResult<IReadOnlyList<string>>([]); // La caducidad se prueba con SQLite real (Api.Tests).

    public Task<int> BorrarPartidasTerminadasAsync(DateTimeOffset limite, CancellationToken ct) => Task.FromResult(0);

    public Task<string?> UltimaPartidaAsync(CancellationToken ct)
    {
        lock (_candado)
        {
            return Task.FromResult(_partidas.Keys.LastOrDefault());
        }
    }

    /// <summary>Veces que el actor consultó el log por un commandId.</summary>
    public int ConsultasDeIdempotencia { get; private set; }

    public Task<bool> ComandoYaProcesadoAsync(string partidaId, Guid commandId, CancellationToken ct)
    {
        lock (_candado)
        {
            ConsultasDeIdempotencia++;
            return Task.FromResult(_partidas[partidaId].Eventos.Any(e => e.CommandId == commandId));
        }
    }

    public Task<IReadOnlyDictionary<string, int>> VecesJugadasAsync(CancellationToken ct)
    {
        lock (_candado)
        {
            IReadOnlyDictionary<string, int> veces = _partidas.Values
                .SelectMany(p => p.Eventos.Select(e => e switch
                {
                    RondaAbierta r => r.PreguntaId,
                    DesempateAbierto d => d.PreguntaId,
                    PreguntaCambiada c => c.PreguntaId,
                    _ => null,
                }).Where(id => id is not null).Distinct())
                .GroupBy(id => id!)
                .ToDictionary(g => g.Key, g => g.Count());
            return Task.FromResult(veces);
        }
    }

    /// <summary>Simula que otro proceso escribió en el log (el actor queda desfasado).</summary>
    public void AgregarPorFuera(string partidaId, EventoJuego evento)
    {
        lock (_candado)
        {
            _partidas[partidaId].Eventos.Add(evento);
        }
    }
}

public sealed class PublicadorEspia(Bitacora? bitacora = null) : IPublicadorDeVistas
{
    private readonly ConcurrentQueue<EstadoPartida> _publicados = new();

    private readonly ConcurrentQueue<string> _olvidadas = new();

    public IReadOnlyList<EstadoPartida> Publicados => [.. _publicados];

    public IReadOnlyList<string> Olvidadas => [.. _olvidadas];

    public bool FallarAlPublicar { get; set; }

    public Task PublicarAsync(string partidaId, EstadoPartida estado, CancellationToken ct)
    {
        if (FallarAlPublicar)
        {
            throw new InvalidOperationException("SignalR caído (simulado)");
        }

        _publicados.Enqueue(estado);
        bitacora?.Anotar("publicar");
        return Task.CompletedTask;
    }

    public IReadOnlyList<AudioVista> Audios => [.. _audios];

    private readonly ConcurrentQueue<AudioVista> _audios = new();

    public Task AjustarAudioAsync(string partidaId, AudioVista audio, EstadoPartida estado, CancellationToken ct)
    {
        _audios.Enqueue(audio);
        return Task.CompletedTask;
    }

    public void Olvidar(string partidaId) => _olvidadas.Enqueue(partidaId);
}

public sealed class RelojesEspia(Bitacora? bitacora = null) : IProgramadorDeRelojes
{
    private readonly ConcurrentQueue<OrdenReloj> _ordenes = new();

    public IReadOnlyList<OrdenReloj> Ordenes => [.. _ordenes];

    public void Aplicar(string partidaId, IReadOnlyList<OrdenReloj> ordenes)
    {
        foreach (var orden in ordenes)
        {
            _ordenes.Enqueue(orden);
        }

        bitacora?.Anotar("relojes");
    }

    public void CancelarTodos(string partidaId) => bitacora?.Anotar("cancelar");
}

public sealed class FuenteFija(IReadOnlyList<Pregunta> preguntas) : IFuenteDePreguntas
{
    public Task<IReadOnlyList<Pregunta>> CargarAsync(CancellationToken ct) => Task.FromResult(preguntas);
}
