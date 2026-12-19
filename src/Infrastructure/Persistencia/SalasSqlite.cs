using CienChamacos.Application;
using Microsoft.EntityFrameworkCore;

namespace CienChamacos.Infrastructure.Persistencia;

/// <summary>Salas en SQLite (ADR 0018).</summary>
public sealed class SalasSqlite(IDbContextFactory<JuegoDbContext> fabrica) : IRepositorioDeSalas
{
    public Task<SalaGuardada?> PorIdAsync(string salaId, CancellationToken ct) =>
        BuscarAsync(salas => salas.Where(s => s.Id == salaId), ct);

    public Task<SalaGuardada?> AbiertaDeAsync(string anfitrionId, CancellationToken ct) =>
        BuscarAsync(salas => salas.Where(s => s.AnfitrionId == anfitrionId && s.CerradaEpochMs == null), ct);

    public Task<SalaGuardada?> AbiertaPorHuellaAsync(string huella, CancellationToken ct) =>
        BuscarAsync(salas => salas.Where(s => s.CerradaEpochMs == null && (s.ArbitroHuella == huella || s.PresentadorHuella == huella)), ct);

    public async Task<IReadOnlyList<SalaGuardada>> AbiertasAsync(CancellationToken ct)
    {
        await using var db = await fabrica.CreateDbContextAsync(ct);
        var filas = await db.Salas.AsNoTracking().Where(s => s.CerradaEpochMs == null).OrderBy(s => s.CreadaEpochMs).ToListAsync(ct);
        return [.. filas.Select(DeFila)];
    }

    public async Task CrearAsync(SalaGuardada sala, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(sala);
        await using var db = await fabrica.CreateDbContextAsync(ct);
        db.Salas.Add(AFila(sala));
        await db.SaveChangesAsync(ct);
    }

    public async Task GuardarAsync(SalaGuardada sala, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(sala);
        await using var db = await fabrica.CreateDbContextAsync(ct);
        db.Salas.Update(AFila(sala));
        await db.SaveChangesAsync(ct);
    }

    private async Task<SalaGuardada?> BuscarAsync(Func<IQueryable<SalaFila>, IQueryable<SalaFila>> filtro, CancellationToken ct)
    {
        await using var db = await fabrica.CreateDbContextAsync(ct);
        var f = await filtro(db.Salas.AsNoTracking()).SingleOrDefaultAsync(ct);
        return f is null ? null : DeFila(f);
    }

    private static SalaGuardada DeFila(SalaFila f) => new(
        f.Id,
        f.AnfitrionId,
        f.Nombre,
        new CodigoGuardado(f.ArbitroHuella, f.ArbitroCifrado, f.ArbitroVersion),
        new CodigoGuardado(f.PresentadorHuella, f.PresentadorCifrado, f.PresentadorVersion),
        DateTimeOffset.FromUnixTimeMilliseconds(f.CreadaEpochMs),
        f.CerradaEpochMs is { } cerrada ? DateTimeOffset.FromUnixTimeMilliseconds(cerrada) : null);

    private static SalaFila AFila(SalaGuardada s) => new()
    {
        Id = s.Id,
        AnfitrionId = s.AnfitrionId,
        Nombre = s.Nombre,
        ArbitroHuella = s.Arbitro.Huella,
        ArbitroCifrado = s.Arbitro.Cifrado,
        ArbitroVersion = s.Arbitro.Version,
        PresentadorHuella = s.Presentador.Huella,
        PresentadorCifrado = s.Presentador.Cifrado,
        PresentadorVersion = s.Presentador.Version,
        CreadaEpochMs = s.Creada.ToUnixTimeMilliseconds(),
        CerradaEpochMs = s.Cerrada?.ToUnixTimeMilliseconds(),
    };
}
