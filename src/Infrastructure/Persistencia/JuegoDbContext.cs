using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace CienChamacos.Infrastructure.Persistencia;

/// <summary>Base SQLite del juego (ADR 0006). <c>Eventos</c> es append-only: nunca UPDATE ni DELETE (ADR 0003).</summary>
public sealed class JuegoDbContext(DbContextOptions<JuegoDbContext> options) : IdentityDbContext<Cuenta>(options)
{
    public DbSet<PartidaFila> Partidas => Set<PartidaFila>();

    public DbSet<EventoFila> Eventos => Set<EventoFila>();

    public DbSet<SalaFila> Salas => Set<SalaFila>();

    public DbSet<SecretoFila> Secretos => Set<SecretoFila>();

    public DbSet<CodigoDeCuentaFila> CodigosDeCuenta => Set<CodigoDeCuentaFila>();

    public DbSet<AuditoriaFila> Auditoria => Set<AuditoriaFila>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);
        builder.Entity<PartidaFila>(e =>
        {
            e.ToTable("Partidas");
            e.HasKey(p => p.Id);
            e.Property(p => p.Id).HasMaxLength(32);
            e.Property(p => p.Fase).HasMaxLength(32);
            e.HasIndex(p => p.Fase);
            e.Property(p => p.SalaId).HasMaxLength(32);
            e.HasIndex(p => p.SalaId);
        });

        builder.Entity<EventoFila>(e =>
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

        builder.Entity<SalaFila>(e =>
        {
            e.ToTable("Salas");
            e.HasKey(s => s.Id);
            e.Property(s => s.Id).HasMaxLength(32);
            e.Property(s => s.AnfitrionId).HasMaxLength(450);
            e.Property(s => s.Nombre).HasMaxLength(60);
            // Solo cuentan las abiertas: una por cuenta y ningún código repetido (R-SAL-01, R-SAL-02).
            const string abierta = "\"CerradaEpochMs\" IS NULL";
            e.HasIndex(s => s.AnfitrionId).IsUnique().HasFilter(abierta);
            e.HasIndex(s => s.ArbitroHuella).IsUnique().HasFilter(abierta);
            e.HasIndex(s => s.PresentadorHuella).IsUnique().HasFilter(abierta);
        });

        builder.Entity<Cuenta>(e =>
        {
            e.Property(c => c.Rol).HasConversion<int>().HasDefaultValue(RolDeCuenta.Ninguno);
            // Un solo superadmin: el índice lo impide aunque dos arranques coincidieran.
            e.HasIndex(c => c.Rol).IsUnique().HasFilter("\"Rol\" = 2");
        });

        builder.Entity<AuditoriaFila>(e =>
        {
            e.ToTable("Auditoria");
            e.HasKey(a => a.Id);
            e.Property(a => a.ActorCuentaId).HasMaxLength(450);
            e.Property(a => a.ActorCorreo).HasMaxLength(254);
            e.Property(a => a.Accion).HasMaxLength(64);
            e.Property(a => a.Objetivo).HasMaxLength(450);
            e.Property(a => a.Detalle).HasMaxLength(500);
            e.HasIndex(a => a.CuandoEpochMs);
        });

        builder.Entity<CodigoDeCuentaFila>(e =>
        {
            e.ToTable("CodigosDeCuenta");
            e.HasKey(c => c.Id);
            e.Property(c => c.CuentaId).HasMaxLength(450);
            e.Property(c => c.Proposito).HasMaxLength(16);
            e.Property(c => c.Huella).HasMaxLength(64);
            e.Property(c => c.CorreoNuevo).HasMaxLength(254);
            // Un solo código vivo por cuenta y propósito: pedir otro reemplaza al anterior.
            e.HasIndex(c => new { c.CuentaId, c.Proposito }).IsUnique();
        });

        builder.Entity<SecretoFila>(e =>
        {
            e.ToTable("Secretos");
            e.HasKey(s => s.Nombre);
        });
    }
}

/// <summary>Una partida: configuración y preguntas en JSON, fase actual y creación en epoch ms.</summary>
public sealed class PartidaFila
{
    public required string Id { get; set; }

    /// <summary>Sala dueña (ADR 0018); null en las partidas del modo de evento en casa.</summary>
    public string? SalaId { get; set; }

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

/// <summary>Una sala (ADR 0018). Los códigos se guardan como huella y cifrados, nunca en claro.</summary>
public sealed class SalaFila
{
    public required string Id { get; set; }

    public required string AnfitrionId { get; set; }

    public required string Nombre { get; set; }

    public required string ArbitroHuella { get; set; }

    public required string ArbitroCifrado { get; set; }

    public int ArbitroVersion { get; set; }

    public required string PresentadorHuella { get; set; }

    public required string PresentadorCifrado { get; set; }

    public int PresentadorVersion { get; set; }

    public long CreadaEpochMs { get; set; }

    public long? CerradaEpochMs { get; set; }
}

/// <summary>Un secreto del servidor, cifrado con Data Protection.</summary>
/// <summary>Una acción de administración que quedó anotada (R-ADM-06). Solo se agregan filas: ningún código las edita ni las borra.</summary>
public sealed class AuditoriaFila
{
    public long Id { get; set; }

    public long CuandoEpochMs { get; set; }

    /// <summary>La cuenta que hizo la acción (null si fue el servidor, como al crear el superadmin).</summary>
    public string? ActorCuentaId { get; set; }

    /// <summary>Su correo en ese momento: la fila sigue diciendo quién fue aunque la cuenta se elimine.</summary>
    public string? ActorCorreo { get; set; }

    /// <summary>Qué se hizo, en kebab-case: <c>cerrar-sala</c>, <c>tomar-control</c>, <c>dar-rol</c>, <c>quitar-rol</c>, <c>eliminar-cuenta</c>…</summary>
    public string Accion { get; set; } = "";

    /// <summary>Sobre qué o quién (id o correo de la cuenta, id de la sala).</summary>
    public string? Objetivo { get; set; }

    public string? Detalle { get; set; }
}

public sealed class SecretoFila
{
    public required string Nombre { get; set; }

    public required string Cifrado { get; set; }
}
