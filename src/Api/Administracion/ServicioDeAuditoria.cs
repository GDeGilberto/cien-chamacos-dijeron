using System.Security.Claims;
using CienChamacos.Api.Cuentas;
using CienChamacos.Infrastructure.Persistencia;
using Microsoft.EntityFrameworkCore;

namespace CienChamacos.Api.Administracion;

/// <summary>R-ADM-06: anota cada acción de administración (quién, qué, sobre quién y cuándo). Solo agrega: no hay forma de editar ni borrar
/// una fila desde el código. La leen solo los superadmin.</summary>
internal sealed class ServicioDeAuditoria(IDbContextFactory<JuegoDbContext> fabrica, TimeProvider tiempo)
{
    public const int MaximoPorPagina = 100;

    /// <summary>Anota una acción. <paramref name="actor"/> es quien la hizo (la sesión), o null si la hizo el servidor.</summary>
    public async Task RegistrarAsync(ClaimsPrincipal? actor, string accion, string? objetivo = null, string? detalle = null, CancellationToken ct = default)
    {
        await using var db = await fabrica.CreateDbContextAsync(ct);
        var actorId = actor?.FindFirstValue(EndpointsDeCuentas.ClaimCuenta);
        var correo = actorId is null ? null : await db.Users.Where(u => u.Id == actorId).Select(u => u.Email).FirstOrDefaultAsync(ct);
        db.Auditoria.Add(new AuditoriaFila
        {
            CuandoEpochMs = tiempo.GetUtcNow().ToUnixTimeMilliseconds(),
            ActorCuentaId = actorId,
            ActorCorreo = correo,
            Accion = accion,
            Objetivo = objetivo,
            Detalle = detalle is { Length: > 500 } ? detalle[..500] : detalle,
        });
        await db.SaveChangesAsync(ct);
    }

    /// <summary>Lo más nuevo primero. <paramref name="antesDeId"/>: la siguiente página (las filas con id menor).</summary>
    public async Task<IReadOnlyList<AuditoriaFila>> ListarAsync(long? antesDeId, int cuantas, CancellationToken ct)
    {
        await using var db = await fabrica.CreateDbContextAsync(ct);
        var consulta = db.Auditoria.AsNoTracking().AsQueryable();
        if (antesDeId is { } antes)
        {
            consulta = consulta.Where(a => a.Id < antes);
        }

        return await consulta.OrderByDescending(a => a.Id).Take(Math.Clamp(cuantas, 1, MaximoPorPagina)).ToListAsync(ct);
    }
}
