using CienChamacos.Api.Cuentas;
using CienChamacos.Infrastructure.Persistencia;

namespace CienChamacos.Api.Administracion;

/// <summary>R-ADM-27: nadie administra al superadmin, y eso incluye su sala. Los demás admin no la ven en «Sesiones activas», ni la miran, ni
/// toman el control, ni cambian sus códigos, ni la cierran. Solo el propio superadmin puede hacerlo en su sala.</summary>
internal static class ProteccionDelSuperadmin
{
    /// <summary>¿La sala de <paramref name="anfitrionId"/> está protegida frente a <paramref name="actorId"/>? El rol se lee de la base de datos ahora.</summary>
    public static async Task<bool> ProtegidaAsync(ServicioDeCuentas cuentas, string anfitrionId, string? actorId) =>
        anfitrionId != actorId && await cuentas.RolDeAsync(anfitrionId) == RolDeCuenta.Superadmin;

    public static IResult Rechazo() => Results.Json(new { error = "superadmin" }, statusCode: StatusCodes.Status403Forbidden);
}
