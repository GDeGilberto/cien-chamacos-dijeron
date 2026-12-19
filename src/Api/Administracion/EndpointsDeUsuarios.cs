using System.Security.Claims;
using CienChamacos.Api.Cuentas;
using CienChamacos.Api.Salas;
using CienChamacos.Api.Sesion;
using CienChamacos.Infrastructure.Persistencia;

namespace CienChamacos.Api.Administracion;

/// <summary><c>/api/admin/usuarios</c> (R-ADM-10 a R-ADM-13): lo que un admin hace con las demás cuentas. Un admin puede administrar a otro
/// admin; nadie puede administrar al superadmin (<c>403</c> en cada operación) ni a sí mismo desde aquí (<c>409</c>: para eso está «Mi cuenta»).
/// La política Admin del grupo ya revisó el rol en la base de datos en esta misma petición.</summary>
internal static class EndpointsDeUsuarios
{
    public static void MapUsuarios(this RouteGroupBuilder admin)
    {
        var g = admin.MapGroup("/usuarios");
        g.MapGet("/", ListarAsync);
        g.MapPatch("/{id}", NombreAsync);
        g.MapPut("/{id}/rol", RolAsync);
        g.MapDelete("/{id}", EliminarAsync);
        g.MapPost("/{id}/correo", PedirCorreoAsync);
        g.MapPost("/{id}/correo/confirmar", ConfirmarCorreoAsync);
    }

    private static async Task<IResult> ListarAsync(string? buscar, int? pagina, int? tamano, HttpContext http, ServicioDeUsuarios usuarios, HttpResponse respuesta, CancellationToken ct)
    {
        respuesta.Headers.CacheControl = "no-store";
        var yo = http.User.FindFirstValue(EndpointsDeCuentas.ClaimCuenta);
        var (lista, total) = await usuarios.ListarAsync(buscar, pagina ?? 1, tamano ?? ServicioDeUsuarios.TamanoPorDefecto, ct);
        return Results.Ok(new
        {
            usuarios = lista.Select(u => new
            {
                id = u.Id,
                nombre = u.Nombre,
                correo = u.Correo,
                rol = u.Rol.ToString().ToLowerInvariant(),
                esYo = u.Id == yo,
                partidaEnCurso = u.PartidaEnCurso,
            }),
            total,
            pagina = Math.Max(pagina ?? 1, 1),
            tamano = Math.Clamp(tamano ?? ServicioDeUsuarios.TamanoPorDefecto, 1, ServicioDeUsuarios.TamanoMaximo),
        });
    }

    private static async Task<IResult> NombreAsync(string id, SolicitudNombre s, HttpContext http, ServicioDeCuentas cuentas, ServicioDeAuditoria auditoria, CancellationToken ct)
    {
        var objetivo = await ElegirAsync(http, id, cuentas);
        if (objetivo.Rechazo is not null)
        {
            return objetivo.Rechazo;
        }

        if (!await cuentas.CambiarNombreAsync(objetivo.Cuenta!, s.Nombre))
        {
            return Results.BadRequest(new { error = "nombre" });
        }

        await auditoria.RegistrarAsync(http.User, "editar-cuenta", objetivo.Cuenta!.Email, "nombre", ct);
        return Results.NoContent();
    }

    private static async Task<IResult> RolAsync(string id, SolicitudRol s, HttpContext http, ServicioDeCuentas cuentas, ServicioDeUsuarios usuarios, ServicioDeAuditoria auditoria, ConexionesDeSala conexiones, LimitesDePin limites, CancellationToken ct)
    {
        var objetivo = await ElegirAsync(http, id, cuentas);
        if (objetivo.Rechazo is not null)
        {
            return objetivo.Rechazo;
        }

        // Solo Ninguno <-> Admin: el superadmin no se crea ni se transfiere desde esta pantalla.
        var rol = s.Rol?.Trim().ToLowerInvariant() switch
        {
            "admin" => (RolDeCuenta?)RolDeCuenta.Admin,
            "ninguno" => RolDeCuenta.Ninguno,
            _ => null,
        };
        if (rol is null)
        {
            return Results.BadRequest(new { error = "rol" });
        }

        if (await ConfirmarConContrasena.ExigirAsync(http, objetivo.Actor!, s.ContrasenaActual, cuentas, limites) is { } rechazo)
        {
            return rechazo;
        }

        switch (await usuarios.PonerRolAsync(objetivo.Cuenta!, rol.Value))
        {
            case ServicioDeUsuarios.ResultadoDelRol.Fallo:
                return Results.Conflict(new { error = "no-se-guardo" });
            case ServicioDeUsuarios.ResultadoDelRol.Cambiado:
                if (rol == RolDeCuenta.Ninguno)
                {
                    // R-ADM-14: sin rol no conserva nada de lo que tomó como admin: sus sesiones dejan de valer (la cookie de «tomar el
                    // control» incluida) y se cortan todas sus conexiones, la de espectador y la de árbitro o presentador en salas ajenas.
                    await cuentas.CerrarSesionesAsync(objetivo.Cuenta!);
                    conexiones.CortarDeCuenta(objetivo.Cuenta!.Id);
                }

                await auditoria.RegistrarAsync(http.User, rol == RolDeCuenta.Admin ? "dar-rol" : "quitar-rol", objetivo.Cuenta!.Email, "admin", ct);
                break;
        }

        return Results.NoContent();
    }

    private static async Task<IResult> EliminarAsync(string id, [Microsoft.AspNetCore.Mvc.FromBody] SolicitudConContrasena s, HttpContext http, ServicioDeCuentas cuentas, ServicioDeUsuarios usuarios, ServicioDeAuditoria auditoria, LimitesDePin limites, CancellationToken ct)
    {
        var objetivo = await ElegirAsync(http, id, cuentas);
        if (objetivo.Rechazo is not null)
        {
            return objetivo.Rechazo;
        }

        if (await ConfirmarConContrasena.ExigirAsync(http, objetivo.Actor!, s.ContrasenaActual, cuentas, limites) is { } rechazo)
        {
            return rechazo;
        }

        var correo = objetivo.Cuenta!.Email;
        if (await usuarios.EliminarAsync(objetivo.Cuenta, ct) is not { } teniaPartida)
        {
            return Results.Problem(statusCode: StatusCodes.Status500InternalServerError);
        }

        await auditoria.RegistrarAsync(http.User, "eliminar-cuenta", correo, teniaPartida ? "con partida en curso" : null, ct);
        return Results.NoContent();
    }

    private static async Task<IResult> PedirCorreoAsync(string id, SolicitudCorreoNuevo s, HttpContext http, ServicioDeCuentas cuentas, LimitesDePin limites, CancellationToken ct)
    {
        var objetivo = await ElegirAsync(http, id, cuentas);
        if (objetivo.Rechazo is not null)
        {
            return objetivo.Rechazo;
        }

        if (CorreoDeAdminReservado(objetivo) is { } reservado)
        {
            return reservado;
        }

        if (await ConfirmarConContrasena.ExigirAsync(http, objetivo.Actor!, s.ContrasenaActual, cuentas, limites) is { } rechazo)
        {
            return rechazo;
        }

        if (!string.IsNullOrWhiteSpace(s.CorreoNuevo) && limites.PorCorreo.IntentarConsumir(s.CorreoNuevo.Trim().ToLowerInvariant(), out var reintentarEn) is null)
        {
            return EndpointsDeSesion.Limitado(http, reintentarEn);
        }

        // Quien pide es un admin autenticado: puede saber que esa dirección ya está en uso (nunca se le dice a un tercero).
        return await cuentas.PedirCambioDeCorreoAsync(objetivo.Cuenta!, s.CorreoNuevo, ct) switch
        {
            ServicioDeCuentas.ResultadoDelCorreo.Invalido => Results.BadRequest(new { error = "correo" }),
            ServicioDeCuentas.ResultadoDelCorreo.EnUso => Results.Conflict(new { error = "correo-en-uso" }),
            ServicioDeCuentas.ResultadoDelCorreo.NoEnviado => Results.NotFound(),
            _ => Results.Accepted(),
        };
    }

    private static async Task<IResult> ConfirmarCorreoAsync(string id, SolicitudConfirmarCorreo s, HttpContext http, ServicioDeCuentas cuentas, ServicioDeAuditoria auditoria, ConexionesDeSala conexiones, LimitesDePin limites, CancellationToken ct)
    {
        var objetivo = await ElegirAsync(http, id, cuentas);
        if (objetivo.Rechazo is not null)
        {
            return objetivo.Rechazo;
        }

        if (CorreoDeAdminReservado(objetivo) is { } reservado)
        {
            return reservado;
        }

        if (await ConfirmarConContrasena.ExigirAsync(http, objetivo.Actor!, s.ContrasenaActual, cuentas, limites) is { } rechazo)
        {
            return rechazo;
        }

        var anterior = objetivo.Cuenta!.Email;
        var (resultado, correo) = await cuentas.ConfirmarCambioDeCorreoAsync(objetivo.Cuenta, s.Codigo, ct);
        if (resultado == ServicioDeCuentas.ResultadoDelCorreo.EnUso)
        {
            return Results.Conflict(new { error = "correo-en-uso" });
        }

        if (resultado != ServicioDeCuentas.ResultadoDelCorreo.Ok)
        {
            return Results.BadRequest(new { error = "codigo" });
        }

        // Cambió la llave con que entra: sus sesiones abiertas dejan de valer.
        await cuentas.CerrarSesionesAsync(objetivo.Cuenta);
        conexiones.CortarDeCuenta(objetivo.Cuenta.Id);
        await auditoria.RegistrarAsync(http.User, "cambiar-correo", anterior, $"nuevo: {correo}", ct);
        return Results.Ok(new { correo });
    }

    /// <summary>R-ADM-13: el correo de un admin lo cambia él mismo (en «Mi cuenta») o el superadmin; otro admin no, porque con el correo se
    /// recupera la contraseña y sería quedarse con su cuenta. <c>403 { error: "solo-superadmin" }</c>.</summary>
    private static IResult? CorreoDeAdminReservado(Objetivo o) =>
        o.Cuenta!.Rol != RolDeCuenta.Ninguno && o.Actor!.Rol != RolDeCuenta.Superadmin
            ? Results.Json(new { error = "solo-superadmin" }, statusCode: StatusCodes.Status403Forbidden)
            : null;

    /// <summary>Quién actúa y sobre quién, con las reglas comunes: la cuenta existe (404), no es el superadmin (403) y no es quien actúa (409).</summary>
    private static async Task<Objetivo> ElegirAsync(HttpContext http, string id, ServicioDeCuentas cuentas)
    {
        if (await cuentas.PorIdAsync(http.User.FindFirstValue(EndpointsDeCuentas.ClaimCuenta) ?? "") is not { } actor)
        {
            return new(null, null, Results.Unauthorized());
        }

        if (await cuentas.PorIdAsync(id) is not { EmailConfirmed: true } cuenta)
        {
            return new(actor, null, Results.NotFound());
        }

        if (cuenta.Rol == RolDeCuenta.Superadmin)
        {
            return new(actor, cuenta, Results.Json(new { error = "superadmin" }, statusCode: StatusCodes.Status403Forbidden));
        }

        if (cuenta.Id == actor.Id)
        {
            return new(actor, cuenta, Results.Conflict(new { error = "propia" }));
        }

        return new(actor, cuenta, null);
    }

    private sealed record Objetivo(Cuenta? Actor, Cuenta? Cuenta, IResult? Rechazo);
}

internal sealed record SolicitudRol(string? Rol, string? ContrasenaActual);

internal sealed record SolicitudConContrasena(string? ContrasenaActual);
