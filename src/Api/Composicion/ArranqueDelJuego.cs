using CienChamacos.Application;
using CienChamacos.Infrastructure;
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

        await servicio.RecuperarAsync(cancellationToken);
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    [LoggerMessage(Level = LogLevel.Warning, Message = "No hay PIN de staff (PIN_STAFF o Juego:PinStaff): nadie podrá controlar la partida")]
    private static partial void LogSinPin(ILogger logger);
}
