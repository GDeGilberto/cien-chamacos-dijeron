using CienChamacos.Infrastructure;
using CienChamacos.Infrastructure.Persistencia;
using Microsoft.Extensions.Options;

namespace CienChamacos.Api.Operacion;

/// <summary>
/// Cada hora revisa dos cosas: si toca respaldar (<c>Juego:RespaldoCadaHoras</c> desde el último archivo, así un reinicio no
/// duplica ni salta respaldos) y si queda poco disco.
/// </summary>
internal sealed partial class RespaldoProgramado(
    ServicioDeRespaldos respaldos,
    Metricas metricas,
    TimeProvider tiempo,
    IOptions<OpcionesDelJuego> opciones,
    ILogger<RespaldoProgramado> logger) : BackgroundService
{
    public static readonly TimeSpan Cada = TimeSpan.FromHours(1);
    private const long PocoDiscoMb = 1024;

    public async Task RevisarAsync(CancellationToken ct)
    {
        if (await metricas.DiscoLibreMbAsync(ct) is { } libre && libre < PocoDiscoMb)
        {
            LogPocoDisco(logger, libre);
        }

        var horas = opciones.Value.RespaldoCadaHoras;
        if (horas <= 0 || (respaldos.UltimoRespaldo() is { } ultimo && tiempo.GetUtcNow() - ultimo < TimeSpan.FromHours(horas)))
        {
            return;
        }

        var archivo = await respaldos.RespaldarAsync(ct);
        LogRespaldado(logger, archivo);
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
#pragma warning disable CA1031 // Se reintenta en una hora; una falla al respaldar no debe tirar el servidor.
            catch (Exception ex) when (ex is not OperationCanceledException)
#pragma warning restore CA1031
            {
                LogFalla(logger, ex);
            }
        }
        while (await reloj.WaitForNextTickAsync(stoppingToken));
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Respaldo automático: {Archivo}")]
    private static partial void LogRespaldado(ILogger logger, string archivo);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Quedan {LibreMb} MB libres en el volumen de datos")]
    private static partial void LogPocoDisco(ILogger logger, long libreMb);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Falló la revisión de respaldos")]
    private static partial void LogFalla(ILogger logger, Exception ex);
}
