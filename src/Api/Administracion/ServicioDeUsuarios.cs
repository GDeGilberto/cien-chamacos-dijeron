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
    ConexionesDeSala conexiones,
    ILogDeEventos log,
    IServicioDePartidas partidas)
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

    public enum ResultadoDelRol
    {
        /// <summary>Ya tenía ese rol: no se tocó nada.</summary>
        SinCambio,
        Cambiado,

        /// <summary>No se pudo guardar (otro cambio a la vez, o Identity lo rechazó): el rol sigue como estaba.</summary>
        Fallo,
    }

    /// <summary>Dar o quitar el rol de admin. Solo Ninguno y Admin: el superadmin no se crea desde aquí.</summary>
    public async Task<ResultadoDelRol> PonerRolAsync(Cuenta cuenta, RolDeCuenta rol)
    {
        if (cuenta.Rol == rol)
        {
            return ResultadoDelRol.SinCambio;
        }

        var anterior = cuenta.Rol;
        cuenta.Rol = rol;
        if ((await usuarios.UpdateAsync(cuenta)).Succeeded)
        {
            return ResultadoDelRol.Cambiado;
        }

        cuenta.Rol = anterior;
        return ResultadoDelRol.Fallo;
    }

    /// <summary>Si la cuenta tiene una partida sin terminar en su sala (para avisarle antes de que se elimine a sí misma).</summary>
    public async Task<bool> TienePartidaEnCursoAsync(string cuentaId, CancellationToken ct)
    {
        await using var consulta = await fabrica.CreateDbContextAsync(ct);
        return (await ConPartidaEnCursoAsync(consulta, [cuentaId], ct)).Contains(cuentaId);
    }

    /// <summary>Elimina la cuenta y, solo si se borró, limpia lo suyo: termina sus partidas en curso, cierra su sala abierta y corta sus
    /// conexiones (su cookie ya no vale porque la cuenta no existe). Si el borrado falla no se toca nada. Las partidas que jugó quedan en el
    /// historial. Devuelve si tenía una partida en curso, o null si no se pudo borrar.</summary>
    public async Task<bool?> EliminarAsync(Cuenta cuenta, CancellationToken ct)
    {
        var id = cuenta.Id;
        bool teniaPartida;
        await using (var consulta = await fabrica.CreateDbContextAsync(ct))
        {
            teniaPartida = (await ConPartidaEnCursoAsync(consulta, [id], ct)).Contains(id);
        }

        var sala = await salas.AbiertaDeAsync(id, ct);
        if (!(await usuarios.DeleteAsync(cuenta)).Succeeded)
        {
            return null;
        }

        if (sala is not null)
        {
            await PartidasDeSala.TerminarActivasAsync(sala.Id, log, partidas, ct);
            await servicioDeSalas.CerrarAsync(sala.Id, ct);
            conexiones.CortarSala(sala.Id);
        }

        conexiones.CortarDeCuenta(id);
        await using (var db = await fabrica.CreateDbContextAsync(ct))
        {
            await db.CodigosDeCuenta.Where(c => c.CuentaId == id).ExecuteDeleteAsync(ct);
        }

        return teniaPartida;
    }
}
