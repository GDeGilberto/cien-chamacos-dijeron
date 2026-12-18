using System.Security.Claims;
using CienChamacos.Api.Partidas;
using CienChamacos.Api.Sesion;
using CienChamacos.Application;
using CienChamacos.Domain;
using CienChamacos.Infrastructure;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.Extensions.Options;

namespace CienChamacos.Api.Salas;

/// <summary><c>/api/vinculos</c> (R-SAL-10): la pantalla grande pide un número, el árbitro lo confirma y la pantalla
/// recibe una sesión de tablero de su juego. Esa sesión solo mira: no manda comandos ni reparte códigos.</summary>
internal static class EndpointsDeVinculos
{
    public static void MapVinculos(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/vinculos", Pedir);
        app.MapPost("/api/vinculos/confirmar", Confirmar).RequireAuthorization(EndpointsDePartidas.PoliticaStaff);
        app.MapPost("/api/vinculos/canjear", CanjearAsync);
        app.MapGet("/api/vinculos/estado", EstadoAsync);
    }

    private static IResult Pedir(HttpContext http, VinculosDeProyector vinculos, LimitesDePin limites)
    {
        http.Response.Headers.CacheControl = "no-store";

        // Aquí cuenta cada pedido, no solo los fallos: la ficha no se devuelve.
        if (limites.PorVinculoPedido.IntentarConsumir(Ip(http), out var reintentarEn) is null)
        {
            return EndpointsDeSesion.Limitado(http, reintentarEn);
        }

        return vinculos.Pedir() is { } nuevo ? Results.Ok(nuevo) : Results.StatusCode(StatusCodes.Status429TooManyRequests);
    }

    private static IResult Confirmar(
        SolicitudVinculo solicitud,
        HttpContext http,
        VinculosDeProyector vinculos,
        LimitesDePin limites)
    {
        // Son 4 dígitos: sin límite, el árbitro de otra sala podría adivinar el número de una tele ajena.
        if (limites.PorVinculoFallido.IntentarConsumir(Ip(http), out var reintentarEn) is not { } ficha)
        {
            return EndpointsDeSesion.Limitado(http, reintentarEn);
        }

        if (!vinculos.Confirmar(solicitud.Numero?.Trim(), solicitud.Token, DatosDeTablero(http.User)))
        {
            return Results.NotFound();
        }

        limites.PorVinculoFallido.Devolver(Ip(http), ficha);
        return Results.NoContent();
    }

    private static async Task<IResult> CanjearAsync(SolicitudCanje solicitud, HttpContext http, VinculosDeProyector vinculos)
    {
        var (estado, datos) = vinculos.Canjear(solicitud.Secreto);
        if (estado != EstadoDeCanje.Listo)
        {
            return Results.StatusCode(estado == EstadoDeCanje.Pendiente ? StatusCodes.Status202Accepted : StatusCodes.Status410Gone);
        }

        var identidad = new ClaimsIdentity(datos, CookieAuthenticationDefaults.AuthenticationScheme);
        await http.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, new ClaimsPrincipal(identidad));
        return Results.NoContent();
    }

    /// <summary>R-SAL-12: lo que la tele pregunta cada pocos segundos: si sigue vinculada y si su partida tiene árbitro.</summary>
    private static async Task<IResult> EstadoAsync(string? partida, HttpContext http, ILogDeEventos log, VigilanteDeConexiones vigilante, IOptions<OpcionesDelJuego> opciones)
    {
        http.Response.Headers.CacheControl = "no-store";
        var vinculada = http.User.IsInRole(nameof(Rol.Tablero));

        // Solo se cuenta de una partida propia; de las demás no se dice nada.
        var sinArbitro = vinculada
            && !string.IsNullOrEmpty(partida)
            && await log.SalaDeAsync(partida, http.RequestAborted) == http.User.SalaDeJuego()
            && !vigilante.HayStaff(partida);

        return Results.Ok(new { vinculada, arbitro = !sinArbitro, tableroLibre = opciones.Value.TableroSinVinculo });
    }

    /// <summary>La sesión de la pantalla hereda la del árbitro que la confirma: su sala (o el PIN de casa) y lo que la invalida.</summary>
    private static List<Claim> DatosDeTablero(ClaimsPrincipal arbitro)
    {
        List<Claim> datos = [new(ClaimTypes.Role, nameof(Rol.Tablero))];
        datos.AddRange(arbitro.Claims.Where(c => c.Type is EndpointsDeSesion.ClaimSala or EndpointsDeSesion.ClaimVersion
            or EndpointsDeSesion.ClaimDeCasa or EndpointsDeSesion.ClaimHuellaPin or EndpointsDeSesion.ClaimSesion));
        return datos;
    }

    private static string Ip(HttpContext http) => http.Connection.RemoteIpAddress?.ToString() ?? "desconocida";
}

internal sealed record SolicitudVinculo(string? Numero, string? Token);

internal sealed record SolicitudCanje(string? Secreto);
