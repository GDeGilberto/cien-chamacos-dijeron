using System.Globalization;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using CienChamacos.Domain;
using CienChamacos.Infrastructure;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.Extensions.Options;

namespace CienChamacos.Api.Sesion;

/// <summary><c>/api/sesion</c>: PIN por rol → cookie <c>cc_sesion</c> HttpOnly, SameSite=Strict (A3, A4).</summary>
internal static class EndpointsDeSesion
{
    public const string Cookie = "cc_sesion";

    public static void MapSesion(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/sesion", IniciarAsync);
        app.MapDelete("/api/sesion", async (HttpContext http) =>
        {
            await http.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
            return Results.NoContent();
        });
    }

    private static async Task<IResult> IniciarAsync(
        SolicitudSesion solicitud,
        HttpContext http,
        IOptions<OpcionesDelJuego> opciones,
        LimitadorDePin limitador)
    {
        var esperado = solicitud.Rol switch
        {
            Rol.Staff => opciones.Value.PinStaff,
            Rol.Presentador => opciones.Value.PinPresentador,
            _ => null,
        };
        if (esperado is null)
        {
            return Results.BadRequest(new { error = "rol debe ser Staff o Presentador" });
        }

        // M1: revisar y apartar el intento es una sola operación; si el PIN es correcto se devuelve.
        var clave = http.Connection.RemoteIpAddress?.ToString() ?? "desconocida";
        if (limitador.IntentarConsumir(clave, out var reintentarEn) is not { } ficha)
        {
            http.Response.Headers.RetryAfter = Math.Ceiling(reintentarEn.TotalSeconds).ToString(CultureInfo.InvariantCulture);
            return Results.StatusCode(StatusCodes.Status429TooManyRequests);
        }

        if (esperado.Length == 0 || !MismoPin(esperado, solicitud.Pin ?? ""))
        {
            return Results.Unauthorized();
        }

        limitador.Devolver(clave, ficha);

        var identidad = new ClaimsIdentity(
            [new Claim(ClaimTypes.Role, solicitud.Rol.ToString())],
            CookieAuthenticationDefaults.AuthenticationScheme);
        await http.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, new ClaimsPrincipal(identidad));
        return Results.NoContent();
    }

    private static bool MismoPin(string esperado, string recibido) =>
        CryptographicOperations.FixedTimeEquals(
            SHA256.HashData(Encoding.UTF8.GetBytes(esperado)),
            SHA256.HashData(Encoding.UTF8.GetBytes(recibido)));
}

internal sealed record SolicitudSesion(Rol Rol, string? Pin);
