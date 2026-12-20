using System.Security.Claims;
using CienChamacos.Api.Administracion;
using CienChamacos.Api.Sesion;
using CienChamacos.Infrastructure.Persistencia;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;

namespace CienChamacos.Api.Cuentas;

/// <summary>«Mi cuenta» (R-ADM-12): quien tiene sesión de cuenta cambia su nombre, su correo (con un código al correo nuevo) y su contraseña.
/// Nunca toca otra cuenta: la cuenta sale siempre de la sesión.</summary>
internal static class EndpointsDeMiCuenta
{
    public static void MapMiCuenta(this RouteGroupBuilder cuentas)
    {
        var g = cuentas.MapGroup("/yo").RequireAuthorization(EndpointsDeCuentas.PoliticaDeCuenta);
        g.MapPatch("/", NombreAsync);
        g.MapPost("/contrasena", ContrasenaAsync);
        g.MapPost("/correo", PedirCorreoAsync);
        g.MapPost("/correo/confirmar", ConfirmarCorreoAsync);
        g.MapDelete("/", EliminarAsync);
    }

    /// <summary>R-ADM-28: quien tiene sesión elimina su propia cuenta con su contraseña (lo que prometen los términos). Se borra igual que cuando la
    /// administración elimina una cuenta: se cierra su sala, se terminan sus partidas y se cortan sus conexiones. El superadmin no puede (R-ADM-27).</summary>
    private static async Task<IResult> EliminarAsync([Microsoft.AspNetCore.Mvc.FromBody] SolicitudEliminarPropia s, HttpContext http, ServicioDeCuentas cuentas, ServicioDeUsuarios usuarios, ServicioDeAuditoria auditoria, LimitesDePin limites, CancellationToken ct)
    {
        if (await cuentas.PorIdAsync(http.User.FindFirstValue(EndpointsDeCuentas.ClaimCuenta) ?? "") is not { } cuenta)
        {
            return Results.Unauthorized();
        }

        if (cuenta.Rol == RolDeCuenta.Superadmin)
        {
            return ProteccionDelSuperadmin.Rechazo();
        }

        if (await ConfirmarConContrasena.ExigirAsync(http, cuenta, s.ContrasenaActual, cuentas, limites) is { } rechazo)
        {
            return rechazo;
        }

        var correo = cuenta.Email;
        var rol = cuenta.Rol;
        if (await usuarios.EliminarAsync(cuenta, ct) is not { } teniaPartida)
        {
            return Results.Problem(statusCode: StatusCodes.Status500InternalServerError);
        }

        // Solo las cuentas de administración dejan rastro: de una cuenta normal no queda ni el correo.
        if (rol != RolDeCuenta.Ninguno)
        {
            await auditoria.RegistrarAsync(null, "eliminar-cuenta-propia", correo, teniaPartida ? "con partida en curso" : null, ct);
        }

        await http.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        return Results.NoContent();
    }

    private static async Task<IResult> NombreAsync(SolicitudNombre s, HttpContext http, ServicioDeCuentas cuentas)
    {
        if (await cuentas.PorIdAsync(http.User.FindFirstValue(EndpointsDeCuentas.ClaimCuenta) ?? "") is not { } cuenta)
        {
            return Results.Unauthorized();
        }

        return await cuentas.CambiarNombreAsync(cuenta, s.Nombre) ? Results.NoContent() : Results.BadRequest(new { error = "nombre" });
    }

    private static async Task<IResult> ContrasenaAsync(SolicitudContrasena s, HttpContext http, ServicioDeCuentas cuentas, ServicioDeAuditoria auditoria, LimitesDePin limites, CancellationToken ct)
    {
        if (await cuentas.PorIdAsync(http.User.FindFirstValue(EndpointsDeCuentas.ClaimCuenta) ?? "") is not { } cuenta)
        {
            return Results.Unauthorized();
        }

        if (await ConfirmarConContrasena.ExigirAsync(http, cuenta, s.ContrasenaActual, cuentas, limites) is { } rechazo)
        {
            return rechazo;
        }

        if (!await cuentas.CambiarContrasenaAsync(cuenta, s.ContrasenaActual, s.Nueva))
        {
            return Results.BadRequest(new { error = "nueva" });
        }

        if (cuenta.Rol != RolDeCuenta.Ninguno)
        {
            await auditoria.RegistrarAsync(http.User, "cambiar-contrasena", cuenta.Email, null, ct);
        }

        await RenovarSesionAsync(http, cuenta);
        return Results.NoContent();
    }

    private static async Task<IResult> PedirCorreoAsync(SolicitudCorreoNuevo s, HttpContext http, ServicioDeCuentas cuentas, LimitesDePin limites, CancellationToken ct)
    {
        if (await cuentas.PorIdAsync(http.User.FindFirstValue(EndpointsDeCuentas.ClaimCuenta) ?? "") is not { } cuenta)
        {
            return Results.Unauthorized();
        }

        if (await ConfirmarConContrasena.ExigirAsync(http, cuenta, s.ContrasenaActual, cuentas, limites) is { } rechazo)
        {
            return rechazo;
        }

        if (!string.IsNullOrWhiteSpace(s.CorreoNuevo) && limites.PorCorreo.IntentarConsumir(s.CorreoNuevo.Trim().ToLowerInvariant(), out var reintentarEn) is null)
        {
            return EndpointsDeSesion.Limitado(http, reintentarEn);
        }

        // 202 aunque el correo nuevo ya tenga cuenta: quien pide no se entera de si esa dirección existe (solo no le llega ningún código).
        return await cuentas.PedirCambioDeCorreoAsync(cuenta, s.CorreoNuevo, ct) switch
        {
            ServicioDeCuentas.ResultadoDelCorreo.Invalido => Results.BadRequest(new { error = "correo" }),
            ServicioDeCuentas.ResultadoDelCorreo.NoEnviado => Results.NotFound(),
            _ => Results.Accepted(),
        };
    }

    private static async Task<IResult> ConfirmarCorreoAsync(SolicitudConfirmarCorreo s, HttpContext http, ServicioDeCuentas cuentas, ServicioDeAuditoria auditoria, LimitesDePin limites, CancellationToken ct)
    {
        if (await cuentas.PorIdAsync(http.User.FindFirstValue(EndpointsDeCuentas.ClaimCuenta) ?? "") is not { } cuenta)
        {
            return Results.Unauthorized();
        }

        if (await ConfirmarConContrasena.ExigirAsync(http, cuenta, s.ContrasenaActual, cuentas, limites) is { } rechazo)
        {
            return rechazo;
        }

        var anterior = cuenta.Email;
        var (resultado, correo) = await cuentas.ConfirmarCambioDeCorreoAsync(cuenta, s.Codigo, ct);
        if (resultado != ServicioDeCuentas.ResultadoDelCorreo.Ok)
        {
            return Results.BadRequest(new { error = "codigo" });
        }

        if (cuenta.Rol != RolDeCuenta.Ninguno)
        {
            await auditoria.RegistrarAsync(http.User, "cambiar-correo", anterior, $"nuevo: {correo}", ct);
        }

        return Results.Ok(new { correo });
    }

    /// <summary>Tras cambiar la contraseña el sello de la cuenta cambia y todas las sesiones dejan de valer; esta se renueva con el sello nuevo
    /// (conserva el resto: sala, rol de sala) para que quien la cambió no tenga que volver a entrar.</summary>
    private static async Task RenovarSesionAsync(HttpContext http, Cuenta cuenta)
    {
        var claims = http.User.Claims.Where(c => c.Type != EndpointsDeCuentas.ClaimSello).ToList();
        claims.Add(new Claim(EndpointsDeCuentas.ClaimSello, cuenta.SecurityStamp ?? ""));
        await http.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, new ClaimsPrincipal(new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme)));
    }
}

internal sealed record SolicitudEliminarPropia(string? ContrasenaActual);

internal sealed record SolicitudNombre(string? Nombre);

internal sealed record SolicitudContrasena(string? ContrasenaActual, string? Nueva);

internal sealed record SolicitudCorreoNuevo(string? ContrasenaActual, string? CorreoNuevo);

internal sealed record SolicitudConfirmarCorreo(string? ContrasenaActual, string? Codigo);
