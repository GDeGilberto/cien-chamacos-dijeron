using System.Globalization;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using CienChamacos.Application;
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

    /// <summary>Sesión sacada de un código de sala (ADR 0018): la sala y la versión del código.</summary>
    public const string ClaimSala = "sala";
    public const string ClaimVersion = "version_codigo";

    /// <summary>Marca las sesiones sacadas de un código de la sala de casa.</summary>
    public const string ClaimDeCasa = "de_casa";

    /// <summary>Identifica cada entrada; la pantalla vinculada la hereda para saber de qué árbitro depende (R-SAL-12).</summary>
    public const string ClaimSesion = "sesion";

    /// <summary>La sala de la sesión; null con PIN o sin sesión.</summary>
    public static string? SalaId(this ClaimsPrincipal? usuario) => usuario?.FindFirstValue(ClaimSala);

    /// <summary>De qué sala son las partidas que alcanza esta sesión; null: las del PIN de casa (R-SAL-08).</summary>
    public static string? SalaDeJuego(this ClaimsPrincipal? usuario) =>
        usuario?.FindFirstValue(ClaimDeCasa) is null ? usuario.SalaId() : null;

    /// <summary>Huella (SHA-256, truncada) del PIN del rol. Va dentro de la cookie cifrada por Data Protection.</summary>
    public static string HuellaDelPin(Rol rol, string pin) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes($"{rol}:{pin}")))[..32];

    /// <summary>M8: rechaza la cookie si no trae la huella del PIN vigente de su rol (PIN cambiado o cookie anterior).</summary>
    public static async Task ValidarHuellaAsync(CookieValidatePrincipalContext contexto)
    {
        if (contexto.Principal?.IsInRole(nameof(Rol.Tablero)) == true
            && contexto.Principal.FindFirstValue(ClaimSesion) is { } delArbitro
            && contexto.HttpContext.RequestServices.GetRequiredService<SesionesCerradas>().Cerrada(delArbitro))
        {
            await RechazarAsync(contexto);
            return;
        }

        if (contexto.Principal?.IsInRole(Cuentas.EndpointsDeCuentas.RolCuenta) == true)
        {
            // Sesión de cuenta: vale mientras la cuenta exista y no haya cambiado su contraseña (mismo sello).
            var cuentas = contexto.HttpContext.RequestServices.GetRequiredService<Cuentas.ServicioDeCuentas>();
            if (contexto.Principal.FindFirstValue(Cuentas.EndpointsDeCuentas.ClaimCuenta) is not { } id
                || contexto.Principal.FindFirstValue(Cuentas.EndpointsDeCuentas.ClaimSello) is not { } sello
                || !await cuentas.VigenteAsync(id, sello))
            {
                await RechazarAsync(contexto);
            }

            return;
        }

        if (contexto.Principal.SalaId() is { } salaId)
        {
            // Quien entró a su sala con su cuenta (ADR 0018) además deja de valer si la cuenta se borra o cambia su contraseña.
            if (contexto.Principal!.FindFirstValue(Cuentas.EndpointsDeCuentas.ClaimCuenta) is { } cuentaId
                && (contexto.Principal!.FindFirstValue(Cuentas.EndpointsDeCuentas.ClaimSello) is not { } selloDeCuenta
                    || !await contexto.HttpContext.RequestServices.GetRequiredService<Cuentas.ServicioDeCuentas>().VigenteAsync(cuentaId, selloDeCuenta)))
            {
                await RechazarAsync(contexto);
                return;
            }

            // Sesión de sala: vale mientras la sala siga abierta y no se haya generado otro código (R-SAL-03).
            var salas = contexto.HttpContext.RequestServices.GetRequiredService<ServicioDeSalas>();
            if (!Enum.TryParse<Rol>(contexto.Principal!.FindFirstValue(ClaimTypes.Role), out var rolDeSala)
                || !int.TryParse(contexto.Principal!.FindFirstValue(ClaimVersion), CultureInfo.InvariantCulture, out var version)
                || !await salas.VigenteAsync(new AccesoASala(salaId, QuienValida(rolDeSala), version), contexto.HttpContext.RequestAborted))
            {
                await RechazarAsync(contexto);
            }

            return;
        }

        var opciones = contexto.HttpContext.RequestServices.GetRequiredService<IOptions<OpcionesDelJuego>>().Value;
        var rolTexto = contexto.Principal?.FindFirstValue(ClaimTypes.Role);
        var vigente = Enum.TryParse<Rol>(rolTexto, out var rol)
            ? (rol = QuienValida(rol)) switch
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
            await RechazarAsync(contexto);
        }
    }

    /// <summary>La pantalla vinculada (R-SAL-10) vale lo que valga el árbitro que la confirmó.</summary>
    private static Rol QuienValida(Rol rol) => rol == Rol.Tablero ? Rol.Staff : rol;

    private static async Task RechazarAsync(CookieValidatePrincipalContext contexto)
    {
        contexto.RejectPrincipal();
        await contexto.HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
    }

    public static void MapSesion(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/sesion", IniciarAsync);
        app.MapPost("/api/sesion/codigo", EntrarConCodigoAsync);
        app.MapDelete("/api/sesion", async (HttpContext http, SesionesCerradas cerradas, SesionesDesplazadas desplazadas) =>
        {
            // Un árbitro desplazado (R-SAL-14) solo cierra su propia cookie: la pantalla que vinculó sigue con el juego.
            if (http.User.IsInRole(nameof(Rol.Staff)) && http.User.FindFirstValue(ClaimSesion) is { } sesion && !desplazadas.Desplazada(sesion))
            {
                cerradas.Cerrar(sesion);
            }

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
            [new Claim(ClaimTypes.Role, claveRol), new Claim(ClaimHuellaPin, HuellaDelPin(solicitud.Rol, esperado)), NuevaSesion()],
            CookieAuthenticationDefaults.AuthenticationScheme);
        await http.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, new ClaimsPrincipal(identidad));
        return Results.NoContent();
    }

    private static async Task<IResult> EntrarConCodigoAsync(
        SolicitudCodigo solicitud,
        HttpContext http,
        ServicioDeSalas salas,
        LimitesDePin limites,
        CancellationToken ct)
    {
        var clave = http.Connection.RemoteIpAddress?.ToString() ?? "desconocida";
        if (limites.PorCodigo.IntentarConsumir(clave, out var reintentarEn) is not { } ficha)
        {
            return Limitado(http, reintentarEn);
        }

        if (await salas.CanjearAsync(solicitud.Codigo, ct) is not { } acceso)
        {
            return Results.Unauthorized();
        }

        limites.PorCodigo.Devolver(clave, ficha);
        List<Claim> datos =
        [
            new(ClaimTypes.Role, acceso.Rol.ToString()),
            new(ClaimSala, acceso.SalaId),
            new(ClaimVersion, acceso.Version.ToString(CultureInfo.InvariantCulture)),
            NuevaSesion(),
        ];
        if (acceso.DeCasa)
        {
            datos.Add(new Claim(ClaimDeCasa, "1"));
        }

        var identidad = new ClaimsIdentity(datos, CookieAuthenticationDefaults.AuthenticationScheme);
        await http.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, new ClaimsPrincipal(identidad));
        return Results.Ok(new { rol = acceso.Rol });
    }

    internal static Claim NuevaSesion() => new(ClaimSesion, Guid.NewGuid().ToString("N"));

    internal static IResult Limitado(HttpContext http, TimeSpan reintentarEn)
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

internal sealed record SolicitudCodigo(string? Codigo);

