using CienChamacos.Api.Partidas;
using CienChamacos.Application;

namespace CienChamacos.Api.Salas;

/// <summary><c>/api/invitaciones</c> (R-SAL-08): los códigos para invitar, que pide quien entró con el PIN del árbitro.</summary>
internal static class EndpointsDeInvitaciones
{
    public static void MapInvitaciones(this IEndpointRouteBuilder app) =>
        app.MapPost("/api/invitaciones", async (ServicioDeSalas salas, HttpResponse respuesta, CancellationToken ct) =>
        {
            respuesta.Headers.CacheControl = "no-store";
            var sala = await salas.AbrirAsync(ServicioDeSalas.Casa, "En casa", ct);
            return Results.Ok(new { arbitro = sala.CodigoArbitro, presentador = sala.CodigoPresentador });
        }).RequireAuthorization(EndpointsDePartidas.PoliticaServidor);
}
