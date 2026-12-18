using System.Security.Claims;
using CienChamacos.Api.Cuentas;
using CienChamacos.Application;
using CienChamacos.Domain;

namespace CienChamacos.Api.Salas;

/// <summary>
/// <c>/api/cuentas/sala</c> (ADR 0018, R-SAL-01): quien entró con su cuenta abre su sala y pide los códigos para invitar.
/// Es lo mismo que <c>/api/invitaciones</c>, pero la sala es de la cuenta y no de «la casa» del PIN.
/// </summary>
internal static class EndpointsDeSalaDeCuenta
{
    public static void MapSalaDeCuenta(this IEndpointRouteBuilder app)
    {
        var g = app.MapGroup("/api/cuentas/sala").RequireAuthorization(p => p.RequireRole(EndpointsDeCuentas.RolCuenta));

        // Abre la sala de la cuenta, o devuelve la que ya tiene abierta (una por cuenta).
        g.MapPost("/", async (HttpContext http, ServicioDeCuentas cuentas, ServicioDeSalas salas, HttpResponse respuesta, CancellationToken ct) =>
        {
            respuesta.Headers.CacheControl = "no-store";
            if (await cuentas.PorIdAsync(IdDe(http)) is not { } cuenta)
            {
                return Results.Unauthorized();
            }

            var sala = await salas.AbrirAsync(cuenta.Id, $"Juego de {cuenta.Nombre}", ct);
            return Results.Ok(new { arbitro = sala.CodigoArbitro, presentador = sala.CodigoPresentador });
        });

        // R-SAL-03: otro código para un rol; el anterior y sus conexiones dejan de valer.
        g.MapPost("/cambiar", async (SolicitudCambio solicitud, HttpContext http, ServicioDeSalas salas, ConexionesDeSala conexiones, HttpResponse respuesta, CancellationToken ct) =>
        {
            respuesta.Headers.CacheControl = "no-store";
            Rol? rol = solicitud.Rol?.ToUpperInvariant() switch
            {
                "ARBITRO" => Rol.Staff,
                "PRESENTADOR" => Rol.Presentador,
                _ => null,
            };
            if (rol is null)
            {
                return Results.BadRequest();
            }

            // Solo se cambia el código de la sala propia: no hay forma de pedir la de otra cuenta.
            var abierta = await salas.AbrirAsync(IdDe(http), "Juego", ct);
            if (await salas.RotarAsync(abierta.Id, rol.Value, ct) is not { } sala)
            {
                return Results.NotFound();
            }

            conexiones.Cortar(sala.Id, rol.Value);
            return Results.Ok(new { arbitro = sala.CodigoArbitro, presentador = sala.CodigoPresentador });
        });
    }

    private static string IdDe(HttpContext http) => http.User.FindFirstValue(EndpointsDeCuentas.ClaimCuenta) ?? "";

    internal sealed record SolicitudCambio(string? Rol);
}
