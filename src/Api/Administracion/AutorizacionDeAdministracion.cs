using System.Security.Claims;
using CienChamacos.Api.Cuentas;
using CienChamacos.Infrastructure.Persistencia;
using Microsoft.AspNetCore.Authorization;

namespace CienChamacos.Api.Administracion;

/// <summary>Pide al menos este rol de administración. Se comprueba contra la base de datos en cada petición (R-ADM-01):
/// la cookie solo dice quién es la cuenta, no qué puede hacer, así que quitar un rol vale desde la siguiente petición.</summary>
internal sealed class RequisitoDeRol(RolDeCuenta minimo) : IAuthorizationRequirement
{
    public RolDeCuenta Minimo { get; } = minimo;
}

internal sealed class ManejadorDeRol(ServicioDeCuentas cuentas) : AuthorizationHandler<RequisitoDeRol>
{
    protected override async Task HandleRequirementAsync(AuthorizationHandlerContext contexto, RequisitoDeRol requisito)
    {
        var rol = await cuentas.RolDeAsync(contexto.User.FindFirstValue(EndpointsDeCuentas.ClaimCuenta));
        if (rol >= requisito.Minimo && rol != RolDeCuenta.Ninguno)
        {
            contexto.Succeed(requisito);
        }
    }
}

/// <summary>Las políticas de administración. Ambas piden además una sesión con la marca de una cuenta.</summary>
internal static class PoliticasDeAdministracion
{
    public const string Admin = "Admin";
    public const string Superadmin = "Superadmin";

    public static AuthorizationBuilder AgregarPoliticasDeAdministracion(this AuthorizationBuilder auth) => auth
        .AddPolicy(Admin, p => p.RequireAssertion(c => c.User.FindFirst(EndpointsDeCuentas.ClaimCuenta) is not null).AddRequirements(new RequisitoDeRol(RolDeCuenta.Admin)))
        .AddPolicy(Superadmin, p => p.RequireAssertion(c => c.User.FindFirst(EndpointsDeCuentas.ClaimCuenta) is not null).AddRequirements(new RequisitoDeRol(RolDeCuenta.Superadmin)));
}

/// <summary><c>/api/admin</c> (R-ADM-01): lo que solo ven los administradores. Sin rol, el servidor contesta 403 (o 401 sin sesión)
/// aunque el cliente ya haya ocultado la pantalla.</summary>
internal static class EndpointsDeAdministracion
{
    public static void MapAdministracion(this IEndpointRouteBuilder app)
    {
        var g = app.MapGroup("/api/admin").RequireAuthorization(PoliticasDeAdministracion.Admin);

        // La usa el cliente para saber si puede abrir las pantallas de administración.
        g.MapGet("/acceso", () => Results.NoContent());

        g.MapUsuarios();

        // Solo el superadmin lee la auditoría (R-ADM-06). Lo más nuevo primero; `antes` es el id de la última fila vista.
        g.MapGet("/auditoria", async (long? antes, int? cuantas, ServicioDeAuditoria auditoria, CancellationToken ct) =>
        {
            var filas = await auditoria.ListarAsync(antes, cuantas ?? 50, ct);
            return Results.Ok(new
            {
                registros = filas.Select(a => new
                {
                    id = a.Id,
                    cuando = DateTimeOffset.FromUnixTimeMilliseconds(a.CuandoEpochMs),
                    actor = a.ActorCorreo,
                    accion = a.Accion,
                    objetivo = a.Objetivo,
                    detalle = a.Detalle,
                }),
                siguiente = filas.Count == 0 ? (long?)null : filas[^1].Id,
            });
        }).RequireAuthorization(PoliticasDeAdministracion.Superadmin);
    }
}
