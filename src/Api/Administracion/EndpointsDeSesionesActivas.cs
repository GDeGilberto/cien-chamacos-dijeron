using System.Globalization;
using System.Security.Claims;
using CienChamacos.Api.Cuentas;
using CienChamacos.Api.Salas;
using CienChamacos.Api.Sesion;
using CienChamacos.Application;
using CienChamacos.Domain;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;

namespace CienChamacos.Api.Administracion;

/// <summary>
/// <c>/api/admin/sesiones</c> (R-ADM-20..24): la administración ve las salas en línea, entra a una como árbitro o presentador, cambia sus
/// códigos, desconecta celulares, termina la partida o cierra la sala. El rol se lee de la base de datos en cada petición; cada acción
/// queda en la auditoría. Ninguna respuesta trae códigos de sala ni PIN. La sala de casa (PIN) no se administra aquí.
/// </summary>
internal static class EndpointsDeSesionesActivas
{
    public static void MapSesionesActivas(this IEndpointRouteBuilder app)
    {
        var g = app.MapGroup("/api/admin/sesiones").RequireAuthorization(PoliticasDeAdministracion.Admin);

        g.MapGet("/", ListarAsync);
        g.MapGet("/{salaId}", DetalleAsync);
        g.MapPost("/{salaId}/tomar", TomarAsync);
        g.MapPost("/{salaId}/cambiar-codigos", CambiarCodigosAsync);
        g.MapPost("/{salaId}/desconectar", DesconectarAsync);
        g.MapPost("/{salaId}/terminar-partida", TerminarPartidaAsync);
        g.MapPost("/{salaId}/cerrar", CerrarAsync);
    }

    internal sealed record SolicitudDeRol(string? Rol);

    internal sealed record SolicitudConContrasena(string? Contrasena);

    private static string CuentaDe(HttpContext http) => http.User.FindFirstValue(EndpointsDeCuentas.ClaimCuenta) ?? "";

    /// <summary>«arbitro» → árbitro, «presentador» → presentador; vacío o «ambos» (null en el resultado). Otro valor es inválido.</summary>
    private static bool TryRol(string? texto, out Rol? rol)
    {
        rol = null;
        switch (texto?.ToUpperInvariant())
        {
            case null or "" or "AMBOS":
                return true;
            case "ARBITRO":
                rol = Rol.Staff;
                return true;
            case "PRESENTADOR":
                rol = Rol.Presentador;
                return true;
            default:
                return false;
        }
    }

    private static string NombreDeRol(Rol rol) => rol switch
    {
        Rol.Staff => "arbitro",
        Rol.Presentador => "presentador",
        _ => "pantalla",
    };

    private static async Task<IResult> ListarAsync(
        string? buscar, HttpContext http, ServicioDeSalas salas, ConexionesDeSala conexiones, ServicioDeCuentas cuentas,
        ILogDeEventos log, IServicioDePartidas partidas, IProyector proyector, TimeProvider tiempo, HttpResponse respuesta, CancellationToken ct)
    {
        respuesta.Headers.CacheControl = "no-store";
        var yo = CuentaDe(http);
        var filtro = buscar?.Trim();
        List<object> resultado = [];
        List<(bool Tuya, string Nombre, object Fila)> filas = [];
        foreach (var sala in await salas.AbiertasAsync(ct))
        {
            var activas = conexiones.DeSala(sala.Id);
            if (activas.Count == 0)
            {
                continue; // «en línea»: con al menos un celular o pantalla conectado
            }

            if (await ProteccionDelSuperadmin.ProtegidaAsync(cuentas, sala.AnfitrionId, yo))
            {
                continue; // la sala del superadmin no se administra (R-ADM-27)
            }

            var dueno = await cuentas.PorIdAsync(sala.AnfitrionId);
            if (filtro is { Length: > 0 }
                && !Contiene(sala.Nombre, filtro) && !Contiene(dueno?.Nombre, filtro) && !Contiene(dueno?.Email, filtro))
            {
                continue;
            }

            var tuya = sala.AnfitrionId == yo;
            filas.Add((tuya, sala.Nombre, new
            {
                id = sala.Id,
                nombre = sala.Nombre,
                dueno = dueno is null ? null : new { nombre = dueno.Nombre, correo = dueno.Email },
                tuya,
                conectados = activas.Count,
                arbitro = activas.Any(c => c.Pantalla == Rol.Staff),
                presentador = activas.Any(c => c.Pantalla == Rol.Presentador),
                pantalla = activas.Any(c => c.Pantalla == Rol.Tablero),
                partida = await ResumenAsync(PrimeraOrNull(await log.PartidasActivasDeAsync(sala.Id, ct)), partidas, proyector, tiempo, ct),
                desde = activas[0].Desde,
            }));
        }

        resultado.AddRange(filas.OrderByDescending(f => f.Tuya).ThenBy(f => f.Nombre, StringComparer.CurrentCultureIgnoreCase).Select(f => f.Fila));
        return Results.Ok(new { salas = resultado });
    }

    /// <summary>Lo que cabe en una tarjeta: la fase, la ronda y el marcador. null si la sala no tiene partida en curso.</summary>
    private static async Task<object?> ResumenAsync(string? partidaId, IServicioDePartidas partidas, IProyector proyector, TimeProvider tiempo, CancellationToken ct)
    {
        if (partidaId is null || await partidas.EstadoAsync(partidaId, ct) is not { } estado)
        {
            return null;
        }

        var c = proyector.Tablero(estado, tiempo.GetUtcNow()).Comun;
        return new
        {
            id = partidaId,
            fase = c.Fase.ToString(),
            ronda = c.Ronda is { } r ? new { numero = r.Numero, total = r.Total } : null,
            a = new { nombre = c.A.Nombre, puntos = c.A.Puntos },
            b = new { nombre = c.B.Nombre, puntos = c.B.Puntos },
        };
    }

    private static string? PrimeraOrNull(IReadOnlyList<string> ids) => ids.Count > 0 ? ids[0] : null;

    private static bool Contiene(string? texto, string buscado) => texto?.Contains(buscado, StringComparison.CurrentCultureIgnoreCase) == true;

    private static async Task<IResult> DetalleAsync(
        string salaId, HttpContext http, ServicioDeSalas salas, ConexionesDeSala conexiones, ServicioDeCuentas cuentas,
        ILogDeEventos log, IServicioDePartidas partidas, IProyector proyector, TimeProvider tiempo, HttpResponse respuesta, CancellationToken ct)
    {
        respuesta.Headers.CacheControl = "no-store";
        if (await salas.AbiertaAsync(salaId, ct) is not { } sala)
        {
            return Results.NotFound();
        }

        if (await ProteccionDelSuperadmin.ProtegidaAsync(cuentas, sala.AnfitrionId, CuentaDe(http)))
        {
            return ProteccionDelSuperadmin.Rechazo();
        }

        var dueno = await cuentas.PorIdAsync(sala.AnfitrionId);
        List<object> lista = [];
        foreach (var c in conexiones.DeSala(sala.Id))
        {
            var cuenta = c.CuentaId is null ? null : await cuentas.PorIdAsync(c.CuentaId);
            lista.Add(new { rol = NombreDeRol(c.Pantalla), cuenta = cuenta?.Nombre, desde = c.Desde });
        }

        return Results.Ok(new
        {
            id = sala.Id,
            nombre = sala.Nombre,
            dueno = dueno is null ? null : new { nombre = dueno.Nombre, correo = dueno.Email },
            tuya = sala.AnfitrionId == CuentaDe(http),
            creada = sala.Creada,
            conexiones = lista,
            espectadores = conexiones.EspectadoresDe(sala.Id),
            partidaActiva = PrimeraOrNull(await log.PartidasActivasDeAsync(sala.Id, ct)),
            partida = await ResumenAsync(PrimeraOrNull(await log.PartidasActivasDeAsync(sala.Id, ct)), partidas, proyector, tiempo, ct),
        });
    }

    /// <summary>R-ADM-22: la cookie pasa a ser de árbitro o de presentador de esa sala (conserva la marca de la cuenta, así el servidor sigue
    /// leyendo su rol); el cliente abre el hub y llama <c>TomarControl</c>. Se corta lo que esa cuenta tenía en otras salas.</summary>
    private static async Task<IResult> TomarAsync(
        string salaId, string? rol, HttpContext http, ServicioDeSalas salas, ConexionesDeSala conexiones, ServicioDeAuditoria auditoria,
        ServicioDeCuentas cuentas, HttpResponse respuesta, CancellationToken ct)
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

        if (await salas.AbiertaAsync(salaId, ct) is not { } sala)
        {
            return Results.NotFound();
        }

        if (await ProteccionDelSuperadmin.ProtegidaAsync(cuentas, sala.AnfitrionId, CuentaDe(http)))
        {
            return ProteccionDelSuperadmin.Rechazo();
        }

        var identidad = new ClaimsIdentity(
            [
                new Claim(ClaimTypes.Role, rolPedido.Value.ToString()),
                new Claim(EndpointsDeSesion.ClaimSala, sala.Id),
                new Claim(EndpointsDeSesion.ClaimVersion, (rolPedido == Rol.Presentador ? sala.VersionPresentador : sala.VersionArbitro).ToString(CultureInfo.InvariantCulture)),
                new Claim(EndpointsDeCuentas.ClaimCuenta, CuentaDe(http)),
                new Claim(EndpointsDeCuentas.ClaimSello, http.User.FindFirstValue(EndpointsDeCuentas.ClaimSello) ?? ""),
                EndpointsDeSesion.NuevaSesion(),
            ],
            CookieAuthenticationDefaults.AuthenticationScheme);
        await auditoria.RegistrarAsync(http.User, "tomar-control", sala.Id, NombreDeRol(rolPedido.Value), ct);
        conexiones.CortarDeCuenta(CuentaDe(http), exceptoSala: sala.Id);
        await http.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, new ClaimsPrincipal(identidad));
        return Results.Ok(new { rol = NombreDeRol(rolPedido.Value) });
    }

    /// <summary>R-ADM-23: otro código para el árbitro, el presentador o ambos; los anteriores y sus conexiones dejan de valer.</summary>
    private static async Task<IResult> CambiarCodigosAsync(
        string salaId, SolicitudDeRol? solicitud, HttpContext http, ServicioDeSalas salas, ConexionesDeSala conexiones, ServicioDeAuditoria auditoria,
        ServicioDeCuentas cuentas, CancellationToken ct)
    {
        if (!TryRol(solicitud?.Rol, out var rol))
        {
            return Results.BadRequest();
        }

        if (await salas.AbiertaAsync(salaId, ct) is not { } sala)
        {
            return Results.NotFound();
        }

        if (await ProteccionDelSuperadmin.ProtegidaAsync(cuentas, sala.AnfitrionId, CuentaDe(http)))
        {
            return ProteccionDelSuperadmin.Rechazo();
        }

        Rol[] roles = rol is { } uno ? [uno] : [Rol.Staff, Rol.Presentador];
        foreach (var r in roles)
        {
            if (await salas.RotarAsync(salaId, r, ct) is null)
            {
                return Results.NotFound();
            }

            conexiones.Cortar(salaId, r);
        }

        await auditoria.RegistrarAsync(http.User, "cambiar-codigos", salaId, rol is null ? "ambos" : NombreDeRol(rol.Value), ct);
        return Results.NoContent();
    }

    /// <summary>R-ADM-23: corta los celulares y pantallas conectados (sin cambiar códigos: pueden volver a entrar).</summary>
    private static async Task<IResult> DesconectarAsync(
        string salaId, SolicitudDeRol? solicitud, HttpContext http, ServicioDeSalas salas, ConexionesDeSala conexiones, ServicioDeAuditoria auditoria,
        ServicioDeCuentas cuentas, CancellationToken ct)
    {
        if (!TryRol(solicitud?.Rol, out var rol))
        {
            return Results.BadRequest();
        }

        if (await salas.AbiertaAsync(salaId, ct) is not { } sala)
        {
            return Results.NotFound();
        }

        if (await ProteccionDelSuperadmin.ProtegidaAsync(cuentas, sala.AnfitrionId, CuentaDe(http)))
        {
            return ProteccionDelSuperadmin.Rechazo();
        }

        var cortadas = conexiones.Desconectar(salaId, rol);
        await auditoria.RegistrarAsync(http.User, "desconectar", salaId, $"{(rol is null ? "todos" : NombreDeRol(rol.Value))}: {cortadas}", ct);
        return Results.Ok(new { desconectadas = cortadas });
    }

    /// <summary>R-ADM-24: termina la partida en curso (queda Abandonada); la sala sigue abierta. Pide la contraseña de quien actúa.</summary>
    private static async Task<IResult> TerminarPartidaAsync(
        string salaId, SolicitudConContrasena? solicitud, HttpContext http, ServicioDeSalas salas, ServicioDeCuentas cuentas, ILogDeEventos log,
        IServicioDePartidas partidas, ServicioDeAuditoria auditoria, LimitesDePin limites, CancellationToken ct)
    {
        if (await salas.AbiertaAsync(salaId, ct) is not { } sala)
        {
            return Results.NotFound();
        }

        if (await ProteccionDelSuperadmin.ProtegidaAsync(cuentas, sala.AnfitrionId, CuentaDe(http)))
        {
            return ProteccionDelSuperadmin.Rechazo();
        }

        if (await ConfirmarAsync(http, solicitud?.Contrasena, cuentas, limites) is { } rechazo)
        {
            return rechazo;
        }

        var (total, terminadas) = await PartidasDeSala.TerminarActivasAsync(salaId, log, partidas, ct);
        if (total == 0)
        {
            return Results.Conflict(new { error = "sin-partida" });
        }

        if (terminadas == 0)
        {
            return Results.Conflict(new { error = "no-se-pudo" }); // había partida, pero no aceptó terminar
        }

        await auditoria.RegistrarAsync(http.User, "terminar-partida", salaId, null, ct);
        return Results.NoContent();
    }

    /// <summary>R-ADM-24: cierra la sala (sus códigos quedan libres), termina su partida y corta a todos. Pide la contraseña de quien actúa.</summary>
    private static async Task<IResult> CerrarAsync(
        string salaId, SolicitudConContrasena? solicitud, HttpContext http, ServicioDeSalas salas, ServicioDeCuentas cuentas, ILogDeEventos log,
        IServicioDePartidas partidas, ConexionesDeSala conexiones, ServicioDeAuditoria auditoria, LimitesDePin limites, CancellationToken ct)
    {
        if (await salas.AbiertaAsync(salaId, ct) is not { } sala)
        {
            return Results.NotFound();
        }

        if (await ProteccionDelSuperadmin.ProtegidaAsync(cuentas, sala.AnfitrionId, CuentaDe(http)))
        {
            return ProteccionDelSuperadmin.Rechazo();
        }

        if (await ConfirmarAsync(http, solicitud?.Contrasena, cuentas, limites) is { } rechazo)
        {
            return rechazo;
        }

        // Cerrar no se frena porque una partida no acepte terminar (una sala atascada se tiene que poder cerrar): queda anotado.
        var (total, terminadas) = await PartidasDeSala.TerminarActivasAsync(salaId, log, partidas, ct);
        await salas.CerrarAsync(salaId, ct);
        var cortadas = conexiones.CortarSala(salaId);
        var detalle = total > terminadas ? $"conectados: {cortadas}; partidas sin terminar: {total - terminadas}" : $"conectados: {cortadas}";
        await auditoria.RegistrarAsync(http.User, "cerrar-sala", salaId, detalle, ct);
        return Results.Ok(new { desconectadas = cortadas });
    }

    /// <summary>La contraseña de quien actúa, con el mismo límite de intentos que las demás acciones sensibles (R-ADM-11). Null si es correcta; si no,
    /// <c>429</c> o <c>400 { error: "contrasena" }</c> (nunca 401: el cliente no debe tomarlo por una sesión caída).</summary>
    private static async Task<IResult?> ConfirmarAsync(HttpContext http, string? contrasena, ServicioDeCuentas cuentas, LimitesDePin limites) =>
        await cuentas.PorIdAsync(CuentaDe(http)) is not { } actor
            ? Results.Unauthorized()
            : await ConfirmarConContrasena.ExigirAsync(http, actor, contrasena, cuentas, limites);
}
