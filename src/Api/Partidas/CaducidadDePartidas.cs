using CienChamacos.Application;
using CienChamacos.Domain;
using CienChamacos.Infrastructure;
using Microsoft.Extensions.Options;

namespace CienChamacos.Api.Partidas;

/// <summary>
/// R-FIN-04: una partida sin comandos durante <c>Juego:CaducidadPartidaHoras</c> queda Abandonada, como si el staff la
/// hubiera terminado. Así no ocupa memoria, no cuenta para el tope ni frena las actualizaciones. Revisa cada 15 minutos.
/// </summary>
internal sealed partial class CaducidadDePartidas(
    IServicioDePartidas servicio,
    ILogDeEventos log,
    TimeProvider tiempo,
    IOptions<OpcionesDelJuego> opciones,
    ILogger<CaducidadDePartidas> logger) : BackgroundService
{
    public static readonly TimeSpan Cada = TimeSpan.FromMinutes(15);

    public async Task RevisarAsync(CancellationToken ct)
    {
        var horas = opciones.Value.CaducidadPartidaHoras;
        if (horas <= 0)
        {
            return;
        }

        foreach (var partidaId in await log.PartidasSinActividadAsync(tiempo.GetUtcNow() - TimeSpan.FromHours(horas), ct))
        {
            try
            {
                var resultado = await servicio.EnviarAsync(partidaId, new TerminarPartida { CommandId = Guid.NewGuid(), Rol = Rol.Sistema }, ct);
                LogCaducada(logger, partidaId, resultado.Aceptado);
            }
#pragma warning disable CA1031 // Una partida dañada no debe impedir caducar las demás.
            catch (Exception ex) when (ex is not OperationCanceledException)
#pragma warning restore CA1031
            {
                LogFalla(logger, ex, partidaId);
            }
        }
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var reloj = new PeriodicTimer(Cada, tiempo);
        do
        {
            try
            {
                await RevisarAsync(stoppingToken);
            }
#pragma warning disable CA1031 // La revisión se repite; una falla no debe tirar el servidor.
            catch (Exception ex) when (ex is not OperationCanceledException)
#pragma warning restore CA1031
            {
                LogFallaRevision(logger, ex);
            }
        }
        while (await reloj.WaitForNextTickAsync(stoppingToken));
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Partida {PartidaId} caducada por inactividad (aceptada: {Aceptada})")]
    private static partial void LogCaducada(ILogger logger, string partidaId, bool aceptada);

    [LoggerMessage(Level = LogLevel.Error, Message = "No se pudo caducar la partida {PartidaId}")]
    private static partial void LogFalla(ILogger logger, Exception ex, string partidaId);

    [LoggerMessage(Level = LogLevel.Error, Message = "Falló la revisión de partidas caducadas")]
    private static partial void LogFallaRevision(ILogger logger, Exception ex);
}
