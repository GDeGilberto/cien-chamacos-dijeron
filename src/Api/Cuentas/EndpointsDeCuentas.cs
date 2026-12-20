using System.Security.Claims;
using CienChamacos.Api.Sesion;
using CienChamacos.Infrastructure.Persistencia;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.EntityFrameworkCore;

namespace CienChamacos.Api.Cuentas;

/// <summary><c>/api/cuentas</c> (ADR 0018, Figma 17 · A2, F1, F2, G1 a G3): crear cuenta con correo, confirmarla con un código,
/// entrar y recuperar la contraseña. Quien entra recibe una sesión de <c>Cuenta</c>: todavía no controla ningún juego.</summary>
internal static class EndpointsDeCuentas
{
    public const string RolCuenta = "Cuenta";
    public const string ClaimCuenta = "cuenta";

    /// <summary>Sesión de cuenta, o de árbitro de su propia sala abierta con la cuenta: las dos traen la marca de la cuenta.</summary>
    public const string PoliticaDeCuenta = "DeCuenta";
    public const string ClaimSello = "sello";

    public static void MapCuentas(this IEndpointRouteBuilder app)
    {
        var g = app.MapGroup("/api/cuentas");
        g.MapGet("/proveedores", (ServicioDeCuentas cuentas) => Results.Ok(new { correo = cuentas.HayCorreo, google = false }));
        g.MapPost("/", RegistrarAsync);
        g.MapPost("/reenviar", ReenviarAsync);
        g.MapPost("/confirmar", ConfirmarAsync);
        g.MapPost("/entrar", EntrarAsync);
        g.MapPost("/contrasena-temporal", CambiarTemporalAsync);
        g.MapPost("/olvide", OlvideAsync);
        g.MapPost("/restablecer", RestablecerAsync);
        g.MapGet("/yo", YoAsync).RequireAuthorization(PoliticaDeCuenta);
        g.MapMiCuenta();
    }

    private static async Task<IResult> RegistrarAsync(SolicitudRegistro s, HttpContext http, ServicioDeCuentas cuentas, LimitesDePin limites, CancellationToken ct)
    {
        if (!cuentas.HayCorreo)
        {
            return Results.NotFound();
        }

        if (Limitar(http, limites, s.Correo) is { } limitado)
        {
            return limitado;
        }

        // 202 aunque el correo ya tenga cuenta: no se dice cuál es el caso. Solo se avisa si los datos no sirven.
        return await cuentas.RegistrarAsync(s.Nombre, s.Correo, s.Contrasena, s.Terminos, ct)
            ? Results.Accepted()
            : Results.BadRequest(new { error = "Revisa el nombre, el correo, que la contraseña cumpla las reglas y que aceptes los términos." });
    }

    private static async Task<IResult> ReenviarAsync(SolicitudCorreo s, HttpContext http, ServicioDeCuentas cuentas, LimitesDePin limites, CancellationToken ct)
    {
        if (!cuentas.HayCorreo)
        {
            return Results.NotFound();
        }

        if (Limitar(http, limites, s.Correo) is { } limitado)
        {
            return limitado;
        }

        await cuentas.ReenviarAsync(s.Correo, ct);
        return Results.Accepted();
    }

    private static async Task<IResult> ConfirmarAsync(SolicitudConfirmar s, HttpContext http, ServicioDeCuentas cuentas, LimitesDePin limites, CancellationToken ct)
    {
        if (Limitar(http, limites) is { } limitado)
        {
            return limitado;
        }

        if (await cuentas.ConfirmarAsync(s.Correo, s.Codigo, ct) is not { } cuenta)
        {
            return Results.Unauthorized();
        }

        await IniciarSesionAsync(http, cuenta);
        return Results.NoContent();
    }

    private static async Task<IResult> EntrarAsync(SolicitudEntrar s, HttpContext http, ServicioDeCuentas cuentas, LimitesDePin limites)
    {
        if (Limitar(http, limites) is { } limitado)
        {
            return limitado;
        }

        if (await cuentas.EntrarAsync(s.Correo, s.Contrasena) is not { } cuenta)
        {
            return Results.Unauthorized();
        }

        if (cuenta.TemporalVenceEpochMs is not null)
        {
            // Acertó la temporal: no hay sesión hasta que elija una propia (R-ADM-02).
            return Results.Json(new { debeCambiar = true }, statusCode: StatusCodes.Status409Conflict);
        }

        await IniciarSesionAsync(http, cuenta);
        return Results.NoContent();
    }

    private static async Task<IResult> CambiarTemporalAsync(SolicitudTemporal s, HttpContext http, ServicioDeCuentas cuentas, LimitesDePin limites)
    {
        // Solo por IP: este endpoint no manda correos, y gastar el cupo por dirección (3 cada 10 min, compartido con «olvidé mi contraseña»)
        // dejaría a cualquiera bloquear al superadmin hasta que su temporal venza. Adivinar la temporal lo frena el bloqueo de Identity.
        if (Limitar(http, limites) is { } limitado)
        {
            return limitado;
        }

        if (await cuentas.CambiarTemporalAsync(s.Correo, s.Temporal, s.Nueva) is not { } cuenta)
        {
            return Results.BadRequest(new { error = "Revisa la contraseña temporal (vence a las 24 horas) y que la nueva cumpla las reglas." });
        }

        await IniciarSesionAsync(http, cuenta);
        return Results.NoContent();
    }

    private static async Task<IResult> OlvideAsync(SolicitudCorreo s, HttpContext http, ServicioDeCuentas cuentas, LimitesDePin limites, CancellationToken ct)
    {
        if (!cuentas.HayCorreo)
        {
            return Results.NotFound();
        }

        if (Limitar(http, limites, s.Correo) is { } limitado)
        {
            return limitado;
        }

        await cuentas.OlvideAsync(s.Correo, ct);
        return Results.Accepted();
    }

    private static async Task<IResult> RestablecerAsync(SolicitudRestablecer s, HttpContext http, ServicioDeCuentas cuentas, LimitesDePin limites, CancellationToken ct)
    {
        if (Limitar(http, limites) is { } limitado)
        {
            return limitado;
        }

        return await cuentas.RestablecerAsync(s.Correo, s.Codigo, s.Contrasena, ct) ? Results.NoContent() : Results.Unauthorized();
    }

    private static async Task<IResult> YoAsync(HttpContext http, ServicioDeCuentas cuentas, Administracion.ServicioDeUsuarios usuarios, CancellationToken ct)
    {
        var cuenta = await cuentas.PorIdAsync(http.User.FindFirstValue(ClaimCuenta) ?? "");
        return cuenta is null
            ? Results.Unauthorized()
            : Results.Ok(new { nombre = cuenta.Nombre, correo = cuenta.Email, rol = cuenta.Rol.ToString().ToLowerInvariant(), partidaEnCurso = await usuarios.TienePartidaEnCursoAsync(cuenta.Id, ct) });
    }

    internal static async Task IniciarSesionAsync(HttpContext http, Cuenta cuenta)
    {
        // R-DAT-02: entrar cuenta como actividad y cancela cualquier aviso de borrado por inactividad.
        var ahora = http.RequestServices.GetRequiredService<TimeProvider>().GetUtcNow().ToUnixTimeMilliseconds();
        await using (var db = await http.RequestServices.GetRequiredService<IDbContextFactory<JuegoDbContext>>().CreateDbContextAsync(http.RequestAborted))
        {
            await db.Users.Where(u => u.Id == cuenta.Id)
                .ExecuteUpdateAsync(c => c.SetProperty(u => u.UltimoAccesoEpochMs, ahora).SetProperty(u => u.AvisoDeBorradoEpochMs, (long?)null), http.RequestAborted);
        }

        var identidad = new ClaimsIdentity(
            [
                new Claim(ClaimTypes.Role, RolCuenta),
                new Claim(ClaimCuenta, cuenta.Id),
                new Claim(ClaimSello, cuenta.SecurityStamp ?? ""),
                new Claim(EndpointsDeSesion.ClaimSesion, Guid.NewGuid().ToString("N")),
            ],
            CookieAuthenticationDefaults.AuthenticationScheme);
        await http.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, new ClaimsPrincipal(identidad));
    }

    /// <summary>Cuenta cada petición: por IP y, si hay correo, también por correo (para no llenarle la bandeja a nadie).</summary>
    internal static IResult? Limitar(HttpContext http, LimitesDePin limites, string? correo = null)
    {
        var ip = http.Connection.RemoteIpAddress?.ToString() ?? "desconocida";
        if (limites.PorCuenta.IntentarConsumir(ip, out var reintentarEn) is null)
        {
            return EndpointsDeSesion.Limitado(http, reintentarEn);
        }

        if (!string.IsNullOrWhiteSpace(correo) && limites.PorCorreo.IntentarConsumir(correo.Trim().ToLowerInvariant(), out reintentarEn) is null)
        {
            return EndpointsDeSesion.Limitado(http, reintentarEn);
        }

        // Tope global: quien pruebe muchas direcciones distintas no puede gastar la cuota del proveedor ni dejarlo mandando a direcciones falsas.
        if (!string.IsNullOrWhiteSpace(correo) && limites.CorreosPorHora is { } global && global.IntentarConsumir("correos", out reintentarEn) is null)
        {
            return EndpointsDeSesion.Limitado(http, reintentarEn);
        }

        return null;
    }
}

internal sealed record SolicitudRegistro(string? Nombre, string? Correo, string? Contrasena, string? Terminos);

internal sealed record SolicitudCorreo(string? Correo);

internal sealed record SolicitudConfirmar(string? Correo, string? Codigo);

internal sealed record SolicitudEntrar(string? Correo, string? Contrasena);

internal sealed record SolicitudTemporal(string? Correo, string? Temporal, string? Nueva);

internal sealed record SolicitudRestablecer(string? Correo, string? Codigo, string? Contrasena);
