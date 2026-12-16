using CienChamacos.Api.Partidas;
using CienChamacos.Application;
using CienChamacos.Domain;

namespace CienChamacos.Api.Salas;

/// <summary><c>/api/invitaciones</c> (R-SAL-08): los códigos para invitar, que pide quien entró con el PIN del árbitro.</summary>
internal static class EndpointsDeInvitaciones
{
    public static void MapInvitaciones(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/invitaciones", async (ServicioDeSalas salas, HttpResponse respuesta, CancellationToken ct) =>
        {
            respuesta.Headers.CacheControl = "no-store";
            var sala = await salas.AbrirAsync(ServicioDeSalas.Casa, "En casa", ct);
            return Results.Ok(new { arbitro = sala.CodigoArbitro, presentador = sala.CodigoPresentador });
        }).RequireAuthorization(EndpointsDePartidas.PoliticaServidor);

        // R-SAL-03: otro código para un rol; el anterior y sus conexiones dejan de valer.
        app.MapPost("/api/invitaciones/cambiar", async (SolicitudCambio solicitud, ServicioDeSalas salas, ConexionesDeSala conexiones, HttpResponse respuesta, CancellationToken ct) =>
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

            var abierta = await salas.AbrirAsync(ServicioDeSalas.Casa, "En casa", ct);
            if (await salas.RotarAsync(abierta.Id, rol.Value, ct) is not { } sala)
            {
                return Results.NotFound();
            }

            conexiones.Cortar(sala.Id, rol.Value);
            return Results.Ok(new { arbitro = sala.CodigoArbitro, presentador = sala.CodigoPresentador });
        }).RequireAuthorization(EndpointsDePartidas.PoliticaServidor);
    }

    internal sealed record SolicitudCambio(string? Rol);
}
