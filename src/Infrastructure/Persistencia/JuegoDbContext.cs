using Microsoft.EntityFrameworkCore;

namespace CienChamacos.Infrastructure.Persistencia;

/// <summary>Base SQLite del juego (ADR 0006). <c>Eventos</c> es append-only: nunca UPDATE ni DELETE (ADR 0003).</summary>
public sealed class JuegoDbContext(DbContextOptions<JuegoDbContext> options) : DbContext(options)
{
    public DbSet<PartidaFila> Partidas => Set<PartidaFila>();

    public DbSet<EventoFila> Eventos => Set<EventoFila>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<PartidaFila>(e =>
        {
            e.ToTable("Partidas");
            e.HasKey(p => p.Id);
            e.Property(p => p.Id).HasMaxLength(32);
            e.Property(p => p.Fase).HasMaxLength(32);
            e.HasIndex(p => p.Fase);
        });

        modelBuilder.Entity<EventoFila>(e =>
        {
            e.ToTable("Eventos");
            e.HasKey(x => x.Id);
            e.Property(x => x.PartidaId).HasMaxLength(32);
            e.Property(x => x.Tipo).HasMaxLength(128);
            e.HasIndex(x => new { x.PartidaId, x.Seq }).IsUnique();
            // No es único: un comando puede producir varios eventos con el mismo commandId.
            e.HasIndex(x => new { x.PartidaId, x.CommandId });
            e.HasOne<PartidaFila>().WithMany().HasForeignKey(x => x.PartidaId).OnDelete(DeleteBehavior.Restrict);
        });
    }
}

/// <summary>Una partida: configuración y preguntas en JSON, fase actual y creación en epoch ms.</summary>
public sealed class PartidaFila
{
    public required string Id { get; set; }

    public required string ConfigJson { get; set; }

    public required string PreguntasJson { get; set; }

    /// <summary>Nombre de <see cref="Domain.Fase"/>. Sirve para saber qué partidas siguen activas.</summary>
    public required string Fase { get; set; }

    public long CreadaEpochMs { get; set; }
}

/// <summary>Un evento del log. <see cref="Seq"/> va de 1 en 1 por partida.</summary>
public sealed class EventoFila
{
    public long Id { get; set; }

    public required string PartidaId { get; set; }

    public long Seq { get; set; }

    /// <summary>Nombre corto del tipo de evento (ver <see cref="SerializadorDeEventos"/>).</summary>
    public required string Tipo { get; set; }

    public required string Json { get; set; }

    public Guid? CommandId { get; set; }

    public long EnEpochMs { get; set; }
}
