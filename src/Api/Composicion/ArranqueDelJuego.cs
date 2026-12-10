using CienChamacos.Application;
using CienChamacos.Infrastructure;
using CienChamacos.Infrastructure.Musica;
using CienChamacos.Infrastructure.Persistencia;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace CienChamacos.Api.Composicion;

/// <summary>
/// Al arrancar, antes de aceptar conexiones: migra solo si <c>Juego:MigrarAlArrancar</c> (desarrollo y pruebas)
/// y recupera las partidas activas en pausa recuperada (R-PAU-05).
/// </summary>
internal sealed partial class ArranqueDelJuego(
    IDbContextFactory<JuegoDbContext> fabrica,
    IOptions<OpcionesDelJuego> opciones,
    IServicioDePartidas servicio,
    ServicioDeMusica musica,
    ILogger<ArranqueDelJuego> logger) : IHostedService
{
    public async Task StartAsync(CancellationToken cancellationToken)
    {
        if (opciones.Value.MigrarAlArrancar)
        {
            await using var db = await fabrica.CreateDbContextAsync(cancellationToken);
            await db.Database.MigrateAsync(cancellationToken);
        }

        if (string.IsNullOrEmpty(opciones.Value.PinStaff))
        {
            LogSinPin(logger);
        }

        try
        {
            musica.LimpiarTemporales(); // D-49: .part huérfanos de una descarga interrumpida
        }
        catch (UnauthorizedAccessException e)
        {
            LogMusica(logger, e);
        }

        await servicio.RecuperarAsync(cancellationToken);
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    [LoggerMessage(Level = LogLevel.Warning, Message = "No pude limpiar la carpeta de música (Juego:CarpetaMusica)")]
    private static partial void LogMusica(ILogger logger, Exception e);

    [LoggerMessage(Level = LogLevel.Warning, Message = "No hay PIN de staff (PIN_STAFF o Juego:PinStaff): nadie podrá controlar la partida")]
    private static partial void LogSinPin(ILogger logger);
}
