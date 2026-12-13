using System.Collections.Concurrent;
using System.Security.Cryptography;
using CienChamacos.Domain;
using Microsoft.Extensions.Logging;

namespace CienChamacos.Application;

/// <summary>
/// Orquesta las partidas: un actor por partida (ADR 0002).
/// Por cada comando: idempotencia → permisos → <see cref="IMotor.Decidir"/> → <see cref="ILogDeEventos.AgregarAsync"/>
/// → <see cref="IProgramadorDeRelojes.Aplicar"/> → <see cref="IPublicadorDeVistas.PublicarAsync"/>.
/// Si guardar falla, el estado en memoria no cambia y no se publica nada (ADR 0003).
/// </summary>
public sealed partial class ServicioDePartidas(
    IMotor motor,
    ILogDeEventos log,
    IProgramadorDeRelojes relojes,
    IPublicadorDeVistas publicador,
    IFuenteDePreguntas fuente,
    TimeProvider tiempo,
    ILogger<ServicioDePartidas> logger,
    IAzar? azar = null) : IServicioDePartidas, IAsyncDisposable
{
    private const string CaracteresDeId = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

    private readonly ConcurrentDictionary<string, ActorDePartida> _actores = new(StringComparer.Ordinal);
    private readonly SemaphoreSlim _cargando = new(1, 1);

    /// <summary>Vida del servicio: lo que ya entró al actor se termina aunque quien lo pidió deje de esperar.</summary>
    private readonly CancellationTokenSource _vida = new();
    private int _desechado;

    public async Task<string> CrearAsync(ConfigPartida config, bool ordenAleatorio, CancellationToken ct, string? salaId = null)
    {
        ArgumentNullException.ThrowIfNull(config);
        var preguntas = await fuente.CargarAsync(ct);
        if (ordenAleatorio)
        {
            // D-43: el azar se decide aquí, fuera del motor. La copia ya barajada es la que se guarda (D-34).
            preguntas = OrdenarAlAzar(preguntas, await log.VecesJugadasAsync(ct), config);
        }

        // Código corto para escribirlo en el tablero; sin 0/O ni 1/I/L.
        var partidaId = RandomNumberGenerator.GetString(CaracteresDeId, 6);
        await log.CrearPartidaAsync(partidaId, config, preguntas, ct, salaId);

        var actor = new ActorDePartida(motor.Crear(partidaId, config, preguntas), 0);
        _actores[partidaId] = actor;
        await actor.EjecutarAsync(() => PublicarAsync(actor), ct);
        return partidaId;
    }

    /// <summary>
    /// D-43: primero las que menos veces han salido en partidas de este servidor (las nunca jugadas, antes que nadie), al azar
    /// dentro de cada grupo. Así no se repiten entre partidas (D-16) y, cuando todas ya salieron, el banco se vuelve a barajar
    /// entero. El motor reparte desde el principio de la lista, y lo que queda después es lo que el staff puede elegir.
    /// </summary>
    private List<Pregunta> OrdenarAlAzar(IReadOnlyList<Pregunta> preguntas, IReadOnlyDictionary<string, int> veces, ConfigPartida config)
    {
        var elegido = azar ?? AzarCriptografico.Instancia;
        var grupos = preguntas.GroupBy(p => veces.GetValueOrDefault(p.Id)).OrderBy(g => g.Key).ToList();
        var resultado = new List<Pregunta>(preguntas.Count);
        foreach (var grupo in grupos)
        {
            resultado.AddRange(Barajador.Barajar(grupo, elegido));
        }

        var necesarias = config.Multiplicadores.Count + Motor.PreguntasDeReemplazo + Motor.PreguntasDeDesempate;
        var sinJugar = preguntas.Count(p => !veces.ContainsKey(p.Id) && ReglasDePregunta.Validar(p) is null);
        if (sinJugar < necesarias && preguntas.Count > 0)
        {
            LogBancoReciclado(logger, sinJugar, necesarias);
        }

        return resultado;
    }

    public async Task<ResultadoComando> EnviarAsync(string partidaId, Comando comando, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(comando);
        for (var intento = 1; ; intento++)
        {
            var actor = await ObtenerActorAsync(partidaId, ct)
                ?? throw new PartidaNoEncontradaException(partidaId);
            try
            {
                return await actor.EjecutarAsync(() => ProcesarAsync(actor, comando), ct);
            }
            catch (ActorRetiradoException) when (intento < 3)
            {
                // El actor se retiró mientras el comando esperaba: se reconstruye desde el log y se reintenta.
            }
            finally
            {
                await SoltarSiEsTransitorioAsync(actor);
            }
        }
    }

    public async Task<EstadoPartida?> EstadoAsync(string partidaId, CancellationToken ct)
    {
        var actor = await ObtenerActorAsync(partidaId, ct);
        if (actor is null)
        {
            return null;
        }

        await SoltarSiEsTransitorioAsync(actor);
        return actor.Estado;
    }

    public async Task RecuperarAsync(CancellationToken ct)
    {
        foreach (var partidaId in await log.PartidasActivasAsync(ct))
        {
            ActorDePartida? actor = null;
            try
            {
                actor = await ObtenerActorAsync(partidaId, ct);
                if (actor is null)
                {
                    continue;
                }

                await actor.EjecutarAsync(
                    async () =>
                    {
                        relojes.CancelarTodos(partidaId);
                        var decision = motor.Recuperar(actor.Estado, tiempo.GetUtcNow());
                        if (decision.Aceptado)
                        {
                            await ConfirmarAsync(actor, decision.Eventos, decision.Relojes, null);
                        }

                        return true;
                    },
                    ct);
                LogRecuperada(logger, partidaId, actor.Version);
            }
#pragma warning disable CA1031 // Una partida dañada no debe impedir recuperar las demás.
            catch (Exception ex) when (ex is not OperationCanceledException)
#pragma warning restore CA1031
            {
                // Sin pausa recuperada no se deja el actor en memoria: el siguiente uso lo reconstruye desde el log.
                if (actor is not null)
                {
                    Descartar(actor);
                }

                LogNoRecuperada(logger, ex, partidaId);
            }
        }
    }

    private async Task<ResultadoComando> ProcesarAsync(ActorDePartida actor, Comando comando)
    {
        // 1. Permisos por rol, antes que nada: un rol sin permiso no consulta el log ni deja rastro
        //    (así no puede "apartar" un commandId ajeno ni llenar la memoria del actor).
        if (!Permisos.PuedeEnviar(comando.Rol, comando))
        {
            var rechazo = new Rechazo(CodigoRechazo.NoPermitido, "Ese rol no puede mandar ese comando");
            return ResultadoComando.No(rechazo, actor.Version);
        }

        // 2. Idempotencia (ADR 0010): mismo commandId, mismo resultado.
        if (actor.Resultados.TryGetValue(comando.CommandId, out var previo))
        {
            return previo;
        }

        if (await log.ComandoYaProcesadoAsync(actor.PartidaId, comando.CommandId, _vida.Token))
        {
            // Se aplicó antes de un reinicio (o salió de la memoria del actor): ya está en el log.
            return actor.Recordar(comando.CommandId, ResultadoComando.Ok(actor.Version));
        }

        // 2b. El audio del tablero no es de la partida (D-41): no pasa por el motor ni por el log.
        if (comando is AjustarAudio audio)
        {
            return await AjustarAudioAsync(actor, audio);
        }

        // 3. Reglas.
        var decision = motor.Decidir(actor.Estado, comando, tiempo.GetUtcNow());
        if (!decision.Aceptado)
        {
            return actor.Recordar(comando.CommandId, ResultadoComando.No(decision.Rechazo!, actor.Version));
        }

        // 4 a 6. Guardar → relojes → publicar. Si guardar falla, la excepción sale sin tocar nada.
        await ConfirmarAsync(actor, decision.Eventos, decision.Relojes, comando.CommandId);
        return actor.Recordar(comando.CommandId, ResultadoComando.Ok(actor.Version));
    }

    private async Task<ResultadoComando> AjustarAudioAsync(ActorDePartida actor, AjustarAudio audio)
    {
        if (actor.Estado.Terminal)
        {
            return actor.Recordar(audio.CommandId, ResultadoComando.No(new Rechazo(CodigoRechazo.EstadoInvalido, "La partida ya terminó"), actor.Version));
        }

        if (audio.Volumen is < 0 or > 100 || audio.VolumenMusica is < 0 or > 100)
        {
            return actor.Recordar(audio.CommandId, ResultadoComando.No(new Rechazo(CodigoRechazo.DatosInvalidos, "El volumen va de 0 a 100"), actor.Version));
        }

        try
        {
            await publicador.AjustarAudioAsync(actor.PartidaId, new AudioVista(audio.Volumen, audio.Silenciado, audio.Musica, audio.Efectos, audio.VolumenMusica), actor.Estado, _vida.Token);
        }
#pragma warning disable CA1031 // Es solo sonido: si no se pudo publicar, la pantalla se pone al día en la siguiente vista.
        catch (Exception ex)
#pragma warning restore CA1031
        {
            LogFallaAlPublicar(logger, ex, actor.PartidaId);
        }

        return actor.Recordar(audio.CommandId, ResultadoComando.Ok(actor.Version));
    }

    private async Task ConfirmarAsync(
        ActorDePartida actor,
        IReadOnlyList<EventoJuego> eventosDelMotor,
        IReadOnlyList<OrdenReloj> ordenes,
        Guid? commandId)
    {
        var eventos = eventosDelMotor
            .Select(e => e.CommandId is null && commandId is not null ? e with { CommandId = commandId } : e)
            .ToList();
        var nuevo = eventos.Aggregate(actor.Estado, motor.Aplicar);

        if (eventos.Count > 0)
        {
            try
            {
                await log.AgregarAsync(actor.PartidaId, actor.Version, eventos, nuevo.Fase, _vida.Token);
            }
            catch (ConflictoDeVersionException)
            {
                // El log avanzó sin este actor: su estado ya no es confiable.
                Descartar(actor);
                throw;
            }

            actor.Estado = nuevo;
            actor.Version += eventos.Count;
        }

        if (nuevo.Terminal)
        {
            relojes.CancelarTodos(actor.PartidaId);
        }
        else
        {
            relojes.Aplicar(actor.PartidaId, ordenes);
        }

        if (eventos.Count > 0)
        {
            await PublicarAsync(actor);
        }

        if (nuevo.Terminal)
        {
            // M6: una partida terminada no ocupa memoria. Ya se publicó su última vista;
            // si alguien se une después, se reconstruye desde el log.
            Descartar(actor);
            publicador.Olvidar(actor.PartidaId);
        }
    }

    /// <summary>Saca al actor del diccionario (solo si sigue siendo el de la partida) y lo retira.</summary>
    private void Descartar(ActorDePartida actor)
    {
        _actores.TryRemove(new KeyValuePair<string, ActorDePartida>(actor.PartidaId, actor));
        actor.Retirar();
    }

    private static async Task SoltarSiEsTransitorioAsync(ActorDePartida actor)
    {
        if (actor.EsTransitorio)
        {
            actor.Retirar();
            await actor.DisposeAsync();
        }
    }

    private async Task<bool> PublicarAsync(ActorDePartida actor)
    {
        try
        {
            await publicador.PublicarAsync(actor.PartidaId, actor.Estado, _vida.Token);
        }
#pragma warning disable CA1031 // El estado ya está guardado: una falla al publicar no deshace el comando; la pantalla se pone al día al reconectar.
        catch (Exception ex)
#pragma warning restore CA1031
        {
            LogFallaAlPublicar(logger, ex, actor.PartidaId);
        }

        return true;
    }

    /// <summary>Actor en memoria, o lo reconstruye desde el log (plegando con <see cref="IMotor.Aplicar"/>).
    /// Una partida terminada se reconstruye en un actor transitorio que no se queda en memoria (M6).</summary>
    private async Task<ActorDePartida?> ObtenerActorAsync(string partidaId, CancellationToken ct)
    {
        if (_actores.TryGetValue(partidaId, out var actor))
        {
            return actor;
        }

        await _cargando.WaitAsync(ct);
        try
        {
            if (_actores.TryGetValue(partidaId, out actor))
            {
                return actor;
            }

            var guardada = await log.LeerAsync(partidaId, ct);
            if (guardada is null)
            {
                return null;
            }

            var estado = guardada.Eventos.Aggregate(
                motor.Crear(guardada.PartidaId, guardada.Config, guardada.Preguntas),
                motor.Aplicar);
            if (estado.Terminal)
            {
                return new ActorDePartida(estado, guardada.Eventos.Count, transitorio: true);
            }

            actor = new ActorDePartida(estado, guardada.Eventos.Count);
            _actores[partidaId] = actor;
            return actor;
        }
        finally
        {
            _cargando.Release();
        }
    }

    public async ValueTask DisposeAsync()
    {
        if (Interlocked.Exchange(ref _desechado, 1) == 1)
        {
            return;
        }

        await _vida.CancelAsync();
        foreach (var actor in _actores.Values)
        {
            await actor.DisposeAsync();
        }

        _vida.Dispose();
        _cargando.Dispose();
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Partida {PartidaId} recuperada con {Version} eventos")]
    private static partial void LogRecuperada(ILogger logger, string partidaId, long version);

    [LoggerMessage(Level = LogLevel.Information, Message = "Quedan {SinJugar} preguntas sin jugar y la partida usa {Necesarias}: se completa con las que menos han salido (se vuelve a barajar el banco)")]
    private static partial void LogBancoReciclado(ILogger logger, int sinJugar, int necesarias);

    [LoggerMessage(Level = LogLevel.Error, Message = "No se pudo recuperar la partida {PartidaId}")]
    private static partial void LogNoRecuperada(ILogger logger, Exception ex, string partidaId);

    [LoggerMessage(Level = LogLevel.Warning, Message = "No se pudo publicar la vista de la partida {PartidaId}")]
    private static partial void LogFallaAlPublicar(ILogger logger, Exception ex, string partidaId);
}

/// <summary>No existe una partida con ese id.</summary>
public sealed class PartidaNoEncontradaException(string partidaId)
    : Exception($"No existe la partida {partidaId}")
{
    public string PartidaId { get; } = partidaId;
}
