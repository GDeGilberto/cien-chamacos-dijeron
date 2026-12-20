using CienChamacos.Domain;

namespace CienChamacos.Application;

/// <summary>Log append-only de eventos por partida (ADR 0003, 0006). Se guarda ANTES de publicar.</summary>
public interface ILogDeEventos
{
    /// <param name="salaId">La sala dueña de la partida (ADR 0018), o null en el modo de evento en casa.</param>
    Task CrearPartidaAsync(string partidaId, ConfigPartida config, IReadOnlyList<Pregunta> preguntas, CancellationToken ct, string? salaId = null);

    /// <summary>La sala de la partida; null si no tiene sala o no existe.</summary>
    Task<string?> SalaDeAsync(string partidaId, CancellationToken ct);

    /// <summary>Como <see cref="PartidasActivasAsync"/>, solo las de esa sala (null: las que no tienen sala).</summary>
    Task<IReadOnlyList<string>> PartidasActivasDeAsync(string? salaId, CancellationToken ct);

    /// <summary>Agrega eventos en una transacción. <paramref name="versionEsperada"/> (eventos ya guardados) protege contra escrituras dobles.
    /// En la misma transacción guarda la <paramref name="fase"/> resultante, para saber qué partidas siguen activas.</summary>
    Task AgregarAsync(string partidaId, long versionEsperada, IReadOnlyList<EventoJuego> eventos, Fase fase, CancellationToken ct);

    /// <summary>Configuración, preguntas y todos los eventos, en orden.</summary>
    Task<PartidaGuardada?> LeerAsync(string partidaId, CancellationToken ct);

    /// <summary>Partidas no terminales, la más reciente primero (para recuperar tras reiniciar y para /ops/estado).</summary>
    Task<IReadOnlyList<string>> PartidasActivasAsync(CancellationToken ct);

    /// <summary>Partidas no terminales creadas antes de <paramref name="limite"/> y sin ningún comando desde entonces (R-FIN-04).
    /// Los eventos sin commandId (la pausa recuperada de cada reinicio) no cuentan como actividad.</summary>
    Task<IReadOnlyList<string>> PartidasSinActividadAsync(DateTimeOffset limite, CancellationToken ct);

    /// <summary>R-DAT-01: borra, con todo su log, las partidas de una sala que ya terminaron y no tienen ningún evento desde <paramref name="limite"/>.
    /// Es la única forma de borrar el log (ADR 0003): nunca se toca una partida en curso ni la del modo en casa. Devuelve cuántas borró.</summary>
    Task<int> BorrarPartidasTerminadasAsync(DateTimeOffset limite, CancellationToken ct);

    /// <summary>La partida sin sala creada más recientemente, en cualquier fase (la "partida actual" del tablero en casa).</summary>
    Task<string?> UltimaPartidaAsync(CancellationToken ct);

    /// <summary>Si este commandId ya se procesó en la partida (idempotencia, ADR 0010).</summary>
    Task<bool> ComandoYaProcesadoAsync(string partidaId, Guid commandId, CancellationToken ct);

    /// <summary>En cuántas partidas de este servidor salió cada pregunta (se abrió como ronda, desempate o reemplazo; D-43).
    /// Solo lee el log: no hay tabla nueva. Las que nunca salieron no aparecen.</summary>
    Task<IReadOnlyDictionary<string, int>> VecesJugadasAsync(CancellationToken ct);
}

/// <summary>El log no está en la versión que esperaba el actor: alguien más escribió en la partida.
/// El actor se descarta y la partida se reconstruye desde el log en el siguiente comando.</summary>
public sealed class ConflictoDeVersionException(string partidaId, long esperada, long encontrada)
    : Exception($"La partida {partidaId} esperaba la versión {esperada} y el log tiene {encontrada}.")
{
    public string PartidaId { get; } = partidaId;
}

public sealed record PartidaGuardada(string PartidaId, ConfigPartida Config, IReadOnlyList<Pregunta> Preguntas, IReadOnlyList<EventoJuego> Eventos);

/// <summary>Programa relojes con TimeProvider. Al vencer encola <see cref="RelojVencido"/> en la partida (ADR 0004).</summary>
public interface IProgramadorDeRelojes
{
    void Aplicar(string partidaId, IReadOnlyList<OrdenReloj> ordenes);

    void CancelarTodos(string partidaId);
}

/// <summary>Manda la vista nueva a cada rol conectado (lo implementa el hub de SignalR).
/// Lo llama el actor de la partida, nunca en paralelo para la misma partida.</summary>
public interface IPublicadorDeVistas
{
    Task PublicarAsync(string partidaId, EstadoPartida estado, CancellationToken ct);

    /// <summary>Fija el sonido del tablero (D-41) y manda las vistas nuevas. Solo vive en memoria: no entra al log.</summary>
    Task AjustarAudioAsync(string partidaId, AudioVista audio, EstadoPartida estado, CancellationToken ct);

    /// <summary>Suelta lo que guarda de la partida (la partida terminó o se va a reconstruir).</summary>
    void Olvidar(string partidaId);
}

/// <summary>Preguntas de la versión Navidad: un CSV en el servidor.</summary>
public interface IFuenteDePreguntas
{
    Task<IReadOnlyList<Pregunta>> CargarAsync(CancellationToken ct);
}

/// <summary>Resultado de enviar un comando a una partida.</summary>
public sealed record ResultadoComando(bool Aceptado, Rechazo? Rechazo, long Version)
{
    public static ResultadoComando Ok(long version) => new(true, null, version);

    public static ResultadoComando No(Rechazo rechazo, long version) => new(false, rechazo, version);
}

/// <summary>
/// Punto de entrada de la aplicación. Cada partida tiene un actor: un Channel que procesa
/// sus comandos de uno en uno (ADR 0002). Orden: idempotencia → Decidir → guardar → relojes → publicar.
/// </summary>
public interface IServicioDePartidas
{
    /// <param name="ordenAleatorio">Si es true (D-43) la copia de preguntas de la partida se baraja al crearla; si es false queda
    /// en el orden del CSV (la lista de Preguntas). Decide el servidor de la API: sin el campo en la petición es true.</param>
    Task<string> CrearAsync(ConfigPartida config, bool ordenAleatorio, CancellationToken ct, string? salaId = null);

    Task<ResultadoComando> EnviarAsync(string partidaId, Comando comando, CancellationToken ct);

    Task<EstadoPartida?> EstadoAsync(string partidaId, CancellationToken ct);

    /// <summary>Al arrancar: reconstruye las partidas activas y las deja en pausa recuperada (R-PAU-05).</summary>
    Task RecuperarAsync(CancellationToken ct);
}
