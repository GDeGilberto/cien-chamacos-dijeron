using System.Diagnostics;
using CienChamacos.Api.TiempoReal;
using CienChamacos.Application;
using CienChamacos.Infrastructure.Persistencia;
using Microsoft.EntityFrameworkCore;

namespace CienChamacos.Api.Operacion;

/// <summary>Estado del servidor para <c>/ops/metricas</c>: solo números, sin nombres ni datos de las partidas.</summary>
internal sealed class Metricas(
    ILogDeEventos log,
    LimitesDelHub hub,
    ServicioDeRespaldos respaldos,
    IDbContextFactory<JuegoDbContext> fabrica,
    TimeProvider tiempo)
{
    private const long Mb = 1024 * 1024;

    private readonly DateTimeOffset _arranque = tiempo.GetUtcNow();

    public async Task<Lectura> LeerAsync(CancellationToken ct)
    {
        var (conexiones, rechazadas, limitadas) = hub.Contadores();
        var archivo = await ArchivoDeLaBaseAsync(ct);
        using var proceso = Process.GetCurrentProcess();
        return new Lectura(
            (await log.PartidasActivasAsync(ct)).Count,
            conexiones,
            rechazadas,
            limitadas,
            proceso.WorkingSet64 / Mb,
            // El -wal forma parte de la base hasta que SQLite lo integra.
            (Tamano(archivo) + Tamano(archivo + "-wal")) / Mb,
            DiscoLibreMb(archivo),
            respaldos.UltimoRespaldo(),
            (long)(tiempo.GetUtcNow() - _arranque).TotalSeconds);
    }

    /// <summary>Megas libres en el disco donde está la base, o null si el sistema no lo dice.</summary>
    public async Task<long?> DiscoLibreMbAsync(CancellationToken ct) => DiscoLibreMb(await ArchivoDeLaBaseAsync(ct));

    private static long Tamano(string archivo) => File.Exists(archivo) ? new FileInfo(archivo).Length : 0;

    private static long? DiscoLibreMb(string archivo)
    {
        try
        {
            var carpeta = Path.GetDirectoryName(Path.GetFullPath(archivo));
            return carpeta is null ? null : new DriveInfo(carpeta).AvailableFreeSpace / Mb;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException)
        {
            return null;
        }
    }

    private async Task<string> ArchivoDeLaBaseAsync(CancellationToken ct)
    {
        await using var db = await fabrica.CreateDbContextAsync(ct);
        return db.Database.GetDbConnection().DataSource;
    }

    internal sealed record Lectura(
        int PartidasActivas,
        int Conexiones,
        long ConexionesRechazadas,
        long LlamadasRechazadas,
        long MemoriaMb,
        long BaseMb,
        long? DiscoLibreMb,
        DateTimeOffset? UltimoRespaldo,
        long SegundosArriba);
}
