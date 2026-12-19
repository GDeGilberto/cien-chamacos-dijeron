using CienChamacos.Api.Salas;
using CienChamacos.Application;
using CienChamacos.Domain;
using CienChamacos.Infrastructure.Persistencia;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace CienChamacos.Api.Administracion;

internal sealed record UsuarioListado(string Id, string Nombre, string Correo, RolDeCuenta Rol, bool PartidaEnCurso);

/// <summary>Administración de usuarios (R-ADM-10): lista con buscador y las acciones que cambian cuentas. No decide quién puede actuar
/// (eso lo hacen las políticas y los endpoints); solo ejecuta.</summary>
internal sealed class ServicioDeUsuarios(
    IDbContextFactory<JuegoDbContext> fabrica,
    UserManager<Cuenta> usuarios,
    IRepositorioDeSalas salas,
    ServicioDeSalas servicioDeSalas,
    ConexionesDeSala conexiones)
{
    public const int TamanoMaximo = 50;
    public const int TamanoPorDefecto = 20;

    /// <summary>Cuentas confirmadas, por nombre y luego correo. <paramref name="buscar"/> busca en nombre y correo (sin distinguir mayúsculas).</summary>
    public async Task<(IReadOnlyList<UsuarioListado> Usuarios, int Total)> ListarAsync(string? buscar, int pagina, int tamano, CancellationToken ct)
    {
        tamano = Math.Clamp(tamano, 1, TamanoMaximo);
        pagina = Math.Max(pagina, 1);
        await using var db = await fabrica.CreateDbContextAsync(ct);
        var consulta = db.Users.AsNoTracking().Where(u => u.EmailConfirmed);
        if (buscar?.Trim() is { Length: > 0 } texto)
        {
            var patron = "%" + texto.Replace("\\", "\\\\", StringComparison.Ordinal).Replace("%", "\\%", StringComparison.Ordinal).Replace("_", "\\_", StringComparison.Ordinal) + "%";
            consulta = consulta.Where(u => EF.Functions.Like(u.Nombre, patron, "\\") || EF.Functions.Like(u.Email!, patron, "\\"));
        }

        var total = await consulta.CountAsync(ct);
        var paginaDeUsuarios = await consulta.OrderBy(u => u.Nombre).ThenBy(u => u.Email).ThenBy(u => u.Id)
            .Skip((pagina - 1) * tamano).Take(tamano)
            .Select(u => new { u.Id, u.Nombre, u.Email, u.Rol })
            .ToListAsync(ct);

        var conPartida = await ConPartidaEnCursoAsync(db, paginaDeUsuarios.Select(u => u.Id).ToList(), ct);

        return ([.. paginaDeUsuarios.Select(u => new UsuarioListado(u.Id, u.Nombre, u.Email ?? "", u.Rol, conPartida.Contains(u.Id)))], total);
    }

    /// <summary>«Partida en curso»: la cuenta tiene sala abierta con alguna partida que no terminó ni se abandonó.</summary>
    private static async Task<HashSet<string>> ConPartidaEnCursoAsync(JuegoDbContext db, List<string> ids, CancellationToken ct)
    {
        string[] terminales = [nameof(Fase.Terminada), nameof(Fase.Abandonada)];
        return (await db.Salas.AsNoTracking()
                .Where(s => s.CerradaEpochMs == null && ids.Contains(s.AnfitrionId)
                    && db.Partidas.Any(p => p.SalaId == s.Id && !terminales.Contains(p.Fase)))
                .Select(s => s.AnfitrionId)
                .ToListAsync(ct))
            .ToHashSet(StringComparer.Ordinal);
    }

    /// <summary>Dar o quitar el rol de admin. Solo Ninguno y Admin: el superadmin no se crea desde aquí. Devuelve si cambió algo.</summary>
    public async Task<bool> PonerRolAsync(Cuenta cuenta, RolDeCuenta rol)
    {
        if (cuenta.Rol == rol)
        {
            return false;
        }

        cuenta.Rol = rol;
        return (await usuarios.UpdateAsync(cuenta)).Succeeded;
    }

    /// <summary>Elimina la cuenta: cierra su sala abierta, corta sus conexiones y la borra (su cookie deja de valer porque la cuenta ya no
    /// existe). Las partidas que jugó quedan en el historial. Devuelve si tenía una partida en curso.</summary>
    public async Task<bool?> EliminarAsync(Cuenta cuenta, CancellationToken ct)
    {
        bool teniaPartida;
        await using (var consulta = await fabrica.CreateDbContextAsync(ct))
        {
            teniaPartida = (await ConPartidaEnCursoAsync(consulta, [cuenta.Id], ct)).Contains(cuenta.Id);
        }

        if (await salas.AbiertaDeAsync(cuenta.Id, ct) is { } sala)
        {
            await servicioDeSalas.CerrarAsync(sala.Id, ct);
            foreach (var c in conexiones.DeSala(sala.Id))
            {
                conexiones.CortarConexion(c.ConexionId);
            }
        }

        conexiones.CortarDeCuenta(cuenta.Id);
        await using (var db = await fabrica.CreateDbContextAsync(ct))
        {
            await db.CodigosDeCuenta.Where(c => c.CuentaId == cuenta.Id).ExecuteDeleteAsync(ct);
        }

        return (await usuarios.DeleteAsync(cuenta)).Succeeded ? teniaPartida : null;
    }
}
