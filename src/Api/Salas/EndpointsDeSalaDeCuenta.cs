using System.Globalization;
using System.Security.Claims;
using CienChamacos.Api.Cuentas;
using CienChamacos.Api.Sesion;
using CienChamacos.Application;
using CienChamacos.Domain;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;

namespace CienChamacos.Api.Salas;

/// <summary>
/// <c>/api/cuentas/sala</c> (ADR 0018, R-SAL-01): quien entró con su cuenta abre su sala, pide los códigos para invitar y entra
/// a ella como árbitro. Es lo mismo que <c>/api/invitaciones</c> y el PIN, pero la sala es de la cuenta y no de «la casa».
/// </summary>
internal static class EndpointsDeSalaDeCuenta
{
    public static void MapSalaDeCuenta(this IEndpointRouteBuilder app)
    {
        var g = app.MapGroup("/api/cuentas/sala").RequireAuthorization(EndpointsDeCuentas.PoliticaDeCuenta);

        // Abre la sala de la cuenta, o devuelve la que ya tiene abierta (una por cuenta).
        g.MapPost("/", async (HttpContext http, ServicioDeCuentas cuentas, ServicioDeSalas salas, HttpResponse respuesta, CancellationToken ct) =>
        {
            respuesta.Headers.CacheControl = "no-store";
            if (await AbrirAsync(http, cuentas, salas, ct) is not { } sala)
            {
                return Results.Unauthorized();
            }

            return Results.Ok(new { arbitro = sala.CodigoArbitro, presentador = sala.CodigoPresentador });
        });

        // Entra a su sala como árbitro (o, con `?rol=presentador`, como presentador; R-SAL-14): de ahí en adelante usa las mismas
        // pantallas que cualquier árbitro o presentador, pero solo ve lo suyo.
        g.MapPost("/entrar", async (string? rol, HttpContext http, ServicioDeCuentas cuentas, ServicioDeSalas salas, HttpResponse respuesta, CancellationToken ct) =>
        {
            respuesta.Headers.CacheControl = "no-store";
            Rol? rolPedido = rol?.ToUpperInvariant() switch
            {
                null or "" or "ARBITRO" => Rol.Staff,
                "PRESENTADOR" => Rol.Presentador,
                _ => null,
            };
            if (rolPedido is null)
            {
                return Results.BadRequest();
            }

            if (await AbrirAsync(http, cuentas, salas, ct) is not { } sala)
            {
                return Results.Unauthorized();
            }

            await IniciarSesionAsync(http, sala, rolPedido.Value);
            return Results.Ok(new { arbitro = sala.CodigoArbitro, presentador = sala.CodigoPresentador });
        });

        // R-SAL-03: otro código para un rol; el anterior y sus conexiones dejan de valer.
        g.MapPost("/cambiar", async (SolicitudCambio solicitud, HttpContext http, ServicioDeCuentas cuentas, ServicioDeSalas salas, ConexionesDeSala conexiones, HttpResponse respuesta, CancellationToken ct) =>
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
            if (await AbrirAsync(http, cuentas, salas, ct) is not { } abierta)
            {
                return Results.Unauthorized();
            }

            if (await salas.RotarAsync(abierta.Id, rol.Value, ct) is not { } sala)
            {
                return Results.NotFound();
            }

            conexiones.Cortar(sala.Id, rol.Value);
            if (http.User.SalaId() is not null && Enum.TryParse<Rol>(http.User.FindFirstValue(ClaimTypes.Role), out var rolDeSesion) && rolDeSesion == rol)
            {
                // Quien cambia el código de su propio rol desde su sesión de sala (árbitro o presentador) no se queda fuera: su cookie se renueva.
                await IniciarSesionAsync(http, sala, rol.Value);
            }

            return Results.Ok(new { arbitro = sala.CodigoArbitro, presentador = sala.CodigoPresentador });
        });
    }

    private static string IdDe(HttpContext http) => http.User.FindFirstValue(EndpointsDeCuentas.ClaimCuenta) ?? "";

    private static async Task<SalaAbierta?> AbrirAsync(HttpContext http, ServicioDeCuentas cuentas, ServicioDeSalas salas, CancellationToken ct) =>
        await cuentas.PorIdAsync(IdDe(http)) is { } cuenta ? await salas.AbrirAsync(cuenta.Id, $"Juego de {cuenta.Nombre}", ct) : null;

    /// <summary>Sesión de árbitro o de presentador de la sala de la cuenta. Conserva la marca de la cuenta (y su sello): si la
    /// cuenta se borra o cambia su contraseña, la sesión deja de valer igual que una sesión de cuenta.</summary>
    private static Task IniciarSesionAsync(HttpContext http, SalaAbierta sala, Rol rol)
    {
        var version = rol == Rol.Presentador ? sala.VersionPresentador : sala.VersionArbitro;
        var identidad = new ClaimsIdentity(
            [
                new Claim(ClaimTypes.Role, rol.ToString()),
                new Claim(EndpointsDeSesion.ClaimSala, sala.Id),
                new Claim(EndpointsDeSesion.ClaimVersion, version.ToString(CultureInfo.InvariantCulture)),
                new Claim(EndpointsDeCuentas.ClaimCuenta, IdDe(http)),
                new Claim(EndpointsDeCuentas.ClaimSello, http.User.FindFirstValue(EndpointsDeCuentas.ClaimSello) ?? ""),
                EndpointsDeSesion.NuevaSesion(),
            ],
            CookieAuthenticationDefaults.AuthenticationScheme);
        return http.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, new ClaimsPrincipal(identidad));
    }

    internal sealed record SolicitudCambio(string? Rol);
}
