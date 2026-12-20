using System.Text.Json;
using CienChamacos.Application;
using CienChamacos.Domain;
using Microsoft.EntityFrameworkCore;

namespace CienChamacos.Infrastructure.Persistencia;

/// <summary>Log de eventos en SQLite (ADR 0003, 0006). Solo agrega filas a <c>Eventos</c>.</summary>
public sealed class LogDeEventosSqlite(
    IDbContextFactory<JuegoDbContext> fabrica,
    SerializadorDeEventos serializador,
    TimeProvider tiempo) : ILogDeEventos
{
    private static readonly string[] Terminales = [nameof(Fase.Terminada), nameof(Fase.Abandonada)];

    public async Task CrearPartidaAsync(string partidaId, ConfigPartida config, IReadOnlyList<Pregunta> preguntas, CancellationToken ct, string? salaId = null)
    {
        await using var db = await fabrica.CreateDbContextAsync(ct);
        db.Partidas.Add(new PartidaFila
        {
            Id = partidaId,
            SalaId = salaId,
            ConfigJson = JsonSerializer.Serialize(config, JsonJuego.Opciones),
            PreguntasJson = JsonSerializer.Serialize(preguntas, JsonJuego.Opciones),
            Fase = nameof(Fase.Preparando),
            CreadaEpochMs = tiempo.GetUtcNow().ToUnixTimeMilliseconds(),
        });
        await db.SaveChangesAsync(ct);
    }

    public async Task AgregarAsync(string partidaId, long versionEsperada, IReadOnlyList<EventoJuego> eventos, Fase fase, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(eventos);
        await using var db = await fabrica.CreateDbContextAsync(ct);
        await using var transaccion = await db.Database.BeginTransactionAsync(ct);

        var partida = await db.Partidas.SingleOrDefaultAsync(p => p.Id == partidaId, ct)
            ?? throw new PartidaNoEncontradaException(partidaId);
        var ultima = await db.Eventos.Where(e => e.PartidaId == partidaId).MaxAsync(e => (long?)e.Seq, ct) ?? 0;
        if (ultima != versionEsperada)
        {
            throw new ConflictoDeVersionException(partidaId, versionEsperada, ultima);
        }

        var seq = versionEsperada;
        foreach (var evento in eventos)
        {
            var (tipo, json) = serializador.Serializar(evento);
            db.Eventos.Add(new EventoFila
            {
                PartidaId = partidaId,
                Seq = ++seq,
                Tipo = tipo,
                Json = json,
                CommandId = evento.CommandId,
                EnEpochMs = evento.En.ToUnixTimeMilliseconds(),
            });
        }

        partida.Fase = fase.ToString();
        await db.SaveChangesAsync(ct);
        await transaccion.CommitAsync(ct);
    }

    public async Task<PartidaGuardada?> LeerAsync(string partidaId, CancellationToken ct)
    {
        await using var db = await fabrica.CreateDbContextAsync(ct);
        var partida = await db.Partidas.AsNoTracking().SingleOrDefaultAsync(p => p.Id == partidaId, ct);
        if (partida is null)
        {
            return null;
        }

        var filas = await db.Eventos.AsNoTracking()
            .Where(e => e.PartidaId == partidaId)
            .OrderBy(e => e.Seq)
            .ToListAsync(ct);

        var config = JsonSerializer.Deserialize<ConfigPartida>(partida.ConfigJson, JsonJuego.Opciones)
            ?? throw new InvalidOperationException($"Partida {partidaId} sin configuración.");
        var preguntas = JsonSerializer.Deserialize<List<Pregunta>>(partida.PreguntasJson, JsonJuego.Opciones) ?? [];
        var eventos = filas.Select(f => serializador.Deserializar(f.Tipo, f.Json)).ToList();
        return new PartidaGuardada(partida.Id, config, preguntas, eventos);
    }

    public async Task<IReadOnlyList<string>> PartidasActivasAsync(CancellationToken ct)
    {
        await using var db = await fabrica.CreateDbContextAsync(ct);
        return await db.Partidas.AsNoTracking()
            .Where(p => !Terminales.Contains(p.Fase))
            .OrderByDescending(p => p.CreadaEpochMs)
            .ThenBy(p => p.Id)
            .Select(p => p.Id)
            .ToListAsync(ct);
    }

    public async Task<string?> SalaDeAsync(string partidaId, CancellationToken ct)
    {
        await using var db = await fabrica.CreateDbContextAsync(ct);
        return await db.Partidas.AsNoTracking().Where(p => p.Id == partidaId).Select(p => p.SalaId).SingleOrDefaultAsync(ct);
    }

    public async Task<IReadOnlyList<string>> PartidasActivasDeAsync(string? salaId, CancellationToken ct)
    {
        await using var db = await fabrica.CreateDbContextAsync(ct);
        return await db.Partidas.AsNoTracking()
            .Where(p => p.SalaId == salaId && !Terminales.Contains(p.Fase))
            .OrderByDescending(p => p.CreadaEpochMs)
            .ThenBy(p => p.Id)
            .Select(p => p.Id)
            .ToListAsync(ct);
    }

    public async Task<IReadOnlyList<string>> PartidasSinActividadAsync(DateTimeOffset limite, CancellationToken ct)
    {
        var desde = limite.ToUnixTimeMilliseconds();
        await using var db = await fabrica.CreateDbContextAsync(ct);
        return await db.Partidas.AsNoTracking()
            .Where(p => !Terminales.Contains(p.Fase) && p.CreadaEpochMs < desde
                && !db.Eventos.Any(e => e.PartidaId == p.Id && e.CommandId != null && e.EnEpochMs >= desde))
            .Select(p => p.Id)
            .ToListAsync(ct);
    }

    public async Task<int> BorrarPartidasTerminadasAsync(DateTimeOffset limite, CancellationToken ct)
    {
        var desde = limite.ToUnixTimeMilliseconds();
        var borradas = 0;
        while (true)
        {
            await using var db = await fabrica.CreateDbContextAsync(ct);
            await using var transaccion = await db.Database.BeginTransactionAsync(ct);
            // De a pocas: la lista viaja como parámetros de SQLite.
            var ids = await db.Partidas.AsNoTracking()
                .Where(p => p.SalaId != null && Terminales.Contains(p.Fase) && p.CreadaEpochMs < desde
                    && !db.Eventos.Any(e => e.PartidaId == p.Id && e.EnEpochMs >= desde))
                .Select(p => p.Id)
                .Take(200)
                .ToListAsync(ct);
            if (ids.Count == 0)
            {
                return borradas;
            }

            await db.Eventos.Where(e => ids.Contains(e.PartidaId)).ExecuteDeleteAsync(ct);
            borradas += await db.Partidas.Where(p => ids.Contains(p.Id)).ExecuteDeleteAsync(ct);
            await transaccion.CommitAsync(ct);
        }
    }

    public async Task<string?> UltimaPartidaAsync(CancellationToken ct)
    {
        await using var db = await fabrica.CreateDbContextAsync(ct);
        return await db.Partidas.AsNoTracking()
            .Where(p => p.SalaId == null)
            .OrderByDescending(p => p.CreadaEpochMs)
            .ThenBy(p => p.Id)
            .Select(p => p.Id)
            .FirstOrDefaultAsync(ct);
    }

    public async Task<bool> ComandoYaProcesadoAsync(string partidaId, Guid commandId, CancellationToken ct)
    {
        await using var db = await fabrica.CreateDbContextAsync(ct);
        return await db.Eventos.AnyAsync(e => e.PartidaId == partidaId && e.CommandId == commandId, ct);
    }

    private static readonly string[] EventosQueAbrenPregunta = [nameof(RondaAbierta), nameof(DesempateAbierto), nameof(PreguntaCambiada)];

    public async Task<IReadOnlyDictionary<string, int>> VecesJugadasAsync(CancellationToken ct)
    {
        await using var db = await fabrica.CreateDbContextAsync(ct);
        var filas = await db.Eventos.AsNoTracking()
            .Where(e => EventosQueAbrenPregunta.Contains(e.Tipo))
            .Select(e => new { e.PartidaId, e.Tipo, e.Json })
            .ToListAsync(ct);
        return filas
            .Select(f => (f.PartidaId, Id: serializador.Deserializar(f.Tipo, f.Json) switch
            {
                RondaAbierta r => r.PreguntaId,
                DesempateAbierto d => d.PreguntaId,
                PreguntaCambiada c => c.PreguntaId,
                _ => null,
            }))
            .Where(x => x.Id is not null)
            .Distinct()
            .GroupBy(x => x.Id!)
            .ToDictionary(g => g.Key, g => g.Count());
    }
}
