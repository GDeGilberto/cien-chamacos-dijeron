using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace CienChamacos.Infrastructure.Persistencia;

/// <summary>Respaldo en línea con <c>VACUUM INTO</c> (ADR 0006). Conserva los últimos N archivos.</summary>
public sealed class ServicioDeRespaldos(
    IDbContextFactory<JuegoDbContext> fabrica,
    IOptions<OpcionesDelJuego> opciones,
    TimeProvider tiempo) : IDisposable
{
    public const string Prefijo = "juego-";

    private readonly SemaphoreSlim _uno = new(1, 1);

    /// <summary>Crea el respaldo y devuelve su ruta completa.</summary>
    public async Task<string> RespaldarAsync(CancellationToken ct)
    {
        var carpeta = Path.GetFullPath(opciones.Value.CarpetaRespaldos);
        await _uno.WaitAsync(ct);
        try
        {
            Directory.CreateDirectory(carpeta);
            var nombre = string.Create(CultureInfo.InvariantCulture, $"{Prefijo}{tiempo.GetUtcNow():yyyyMMdd-HHmmss-fff}.db");
            var ruta = Path.Combine(carpeta, nombre);

            await using (var db = await fabrica.CreateDbContextAsync(ct))
            {
                // La ruta va como parámetro: SQLite acepta una expresión en VACUUM INTO.
                await db.Database.ExecuteSqlAsync($"VACUUM INTO {ruta}", ct);
            }

            var sobrantes = Directory.GetFiles(carpeta, Prefijo + "*.db")
                .OrderDescending(StringComparer.Ordinal)
                .Skip(Math.Max(1, opciones.Value.RespaldosAConservar));
            foreach (var viejo in sobrantes)
            {
                File.Delete(viejo);
            }

            return ruta;
        }
        finally
        {
            _uno.Release();
        }
    }

    public void Dispose() => _uno.Dispose();
}
