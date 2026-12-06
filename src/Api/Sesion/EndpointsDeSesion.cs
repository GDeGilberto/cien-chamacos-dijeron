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

    /// <summary>M8: huella del PIN con el que se abrió la sesión. Si el PIN cambia, la cookie deja de valer.</summary>
    public const string ClaimHuellaPin = "huella_pin";

    /// <summary>Huella (SHA-256, truncada) del PIN del rol. Va dentro de la cookie cifrada por Data Protection.</summary>
    public static string HuellaDelPin(Rol rol, string pin) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes($"{rol}:{pin}")))[..32];

    /// <summary>M8: rechaza la cookie si no trae la huella del PIN vigente de su rol (PIN cambiado o cookie anterior).</summary>
    public static async Task ValidarHuellaAsync(CookieValidatePrincipalContext contexto)
    {
        var opciones = contexto.HttpContext.RequestServices.GetRequiredService<IOptions<OpcionesDelJuego>>().Value;
        var rolTexto = contexto.Principal?.FindFirstValue(ClaimTypes.Role);
        var vigente = Enum.TryParse<Rol>(rolTexto, out var rol)
            ? rol switch
            {
                Rol.Staff => opciones.PinStaff,
                Rol.Presentador => opciones.PinPresentador,
                _ => null,
            }
            : null;
        var huella = contexto.Principal?.FindFirstValue(ClaimHuellaPin);
        if (vigente is null || vigente.Length == 0 || huella is null
            || !CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(huella), Encoding.UTF8.GetBytes(HuellaDelPin(rol, vigente))))
        {
            contexto.RejectPrincipal();
            await contexto.HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        }
    }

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
        LimitesDePin limites)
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
        // M2: además del límite por IP hay uno global por rol, que suma todas las IP.
        var clave = http.Connection.RemoteIpAddress?.ToString() ?? "desconocida";
        var claveRol = solicitud.Rol.ToString();
        if (limites.PorIp.IntentarConsumir(clave, out var reintentarEn) is not { } ficha)
        {
            return Limitado(http, reintentarEn);
        }

        if (limites.PorRol.IntentarConsumir(claveRol, out reintentarEn) is not { } fichaRol)
        {
            limites.PorIp.Devolver(clave, ficha);
            return Limitado(http, reintentarEn);
        }

        if (esperado.Length == 0 || !MismoPin(esperado, solicitud.Pin ?? ""))
        {
            return Results.Unauthorized();
        }

        limites.PorIp.Devolver(clave, ficha);
        limites.PorRol.Devolver(claveRol, fichaRol);

        var identidad = new ClaimsIdentity(
            [new Claim(ClaimTypes.Role, claveRol), new Claim(ClaimHuellaPin, HuellaDelPin(solicitud.Rol, esperado))],
            CookieAuthenticationDefaults.AuthenticationScheme);
        await http.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, new ClaimsPrincipal(identidad));
        return Results.NoContent();
    }

    private static IResult Limitado(HttpContext http, TimeSpan reintentarEn)
    {
        http.Response.Headers.RetryAfter = Math.Ceiling(reintentarEn.TotalSeconds).ToString(CultureInfo.InvariantCulture);
        return Results.StatusCode(StatusCodes.Status429TooManyRequests);
    }

    private static bool MismoPin(string esperado, string recibido) =>
        CryptographicOperations.FixedTimeEquals(
            SHA256.HashData(Encoding.UTF8.GetBytes(esperado)),
            SHA256.HashData(Encoding.UTF8.GetBytes(recibido)));
}

internal sealed record SolicitudSesion(Rol Rol, string? Pin);

