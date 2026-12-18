using CienChamacos.Api.Sesion;
using CienChamacos.Application;
using CienChamacos.Domain;
using CienChamacos.Infrastructure;
using CienChamacos.Infrastructure.Musica;
using Microsoft.Extensions.Options;

namespace CienChamacos.Api.Partidas;

/// <summary><c>/api/partida/actual</c> y <c>POST /api/partidas</c> (docs/06-contratos.md).</summary>
internal static class EndpointsDePartidas
{
    public const string PoliticaStaff = "Staff";

    /// <summary>Árbitro del servidor (PIN), no de una sala: el banco de preguntas y la música son de todos.</summary>
    public const string PoliticaServidor = "StaffDelServidor";

    public static void MapPartidas(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/partida/actual", async (ILogDeEventos log, HttpContext http, IOptions<OpcionesDelJuego> opciones, CancellationToken ct) =>
        {
            // Sin vínculo permitido, quien no tiene sesión no se entera de la partida de la casa.
            if (!opciones.Value.TableroSinVinculo && http.User.Identity?.IsAuthenticated != true)
            {
                return Results.NotFound();
            }

            var activas = await log.PartidasActivasDeAsync(http.User.SalaDeJuego(), ct);
            return activas.Count == 0 ? Results.NotFound() : Results.Ok(new { partidaId = activas[0] });
        });

        app.MapPost("/api/partidas", CrearAsync).RequireAuthorization(PoliticaStaff);
    }

    private static async Task<IResult> CrearAsync(
        SolicitudPartida solicitud,
        HttpContext http,
        IServicioDePartidas servicio,
        ServicioDeMusica musica,
        TurnoDeCreacion turnos,
        CaducidadDePartidas caducidad,
        ILogDeEventos log,
        IOptions<OpcionesDelJuego> opciones,
        CancellationToken ct)
    {
        var errores = new Dictionary<string, string[]>();
        var a = Equipo(solicitud.EquipoA, "equipoA", errores);
        var b = Equipo(solicitud.EquipoB, "equipoB", errores);
        if (a is not null && b is not null)
        {
            (a, b) = Apariencias(a, b, errores);
        }

        var multiplicadores = solicitud.Multiplicadores ?? [.. ConfigPartida.MultiplicadoresPorDefecto];
        if (multiplicadores.Count == 0 || multiplicadores.Any(m => m <= 0))
        {
            errores["multiplicadores"] = ["Al menos una ronda, con multiplicadores positivos"];
        }

        if (solicitud.CiclosMuerteSubita is < 1 or > 10)
        {
            errores["ciclosMuerteSubita"] = ["Entre 1 y 10 ciclos, o sin valor para no cambiar nunca la pregunta"];
        }

        var cancion = solicitud.Musica?.Trim();
        if (!string.IsNullOrEmpty(cancion))
        {
            if (musica.Obtener(cancion) is not { } pista)
            {
                errores["musica"] = [$"Canción desconocida: {cancion}"];
            }
            else if (!pista.Descargada)
            {
                errores["musica"] = ["Esa canción no está descargada en el servidor"];
            }
        }

        if (errores.Count > 0 || a is null || b is null)
        {
            return Results.ValidationProblem(errores);
        }

        var config = new ConfigPartida(a, b, multiplicadores, Tiempos.PorDefecto, solicitud.ModoManual ?? true, solicitud.CiclosMuerteSubita, Vacio(cancion)); // D-44: sin relojes por defecto
        // Contar y crear bajo el mismo candado: dos solicitudes a la vez no pasan del tope.
        using var turno = await turnos.EsperarAsync(ct);

        var maximo = opciones.Value.MaxPartidasActivas;
        if (maximo > 0 && (await log.PartidasActivasAsync(ct)).Count >= maximo)
        {
            await caducidad.RevisarAsync(ct);
            if ((await log.PartidasActivasAsync(ct)).Count >= maximo)
            {
                return Demasiadas("Hay demasiadas partidas abiertas. Termina alguna antes de crear otra.");
            }
        }

        var partidaId = await servicio.CrearAsync(config, solicitud.OrdenAleatorio ?? true, ct, http.User.SalaDeJuego());
        return Results.Created($"/api/partidas/{partidaId}", new { partidaId });
    }

    private static IResult Demasiadas(string motivo) =>
        Results.Json(new { error = motivo }, statusCode: StatusCodes.Status429TooManyRequests);

    private static EquipoConfig? Equipo(SolicitudEquipo? equipo, string campo, Dictionary<string, string[]> errores)
    {
        var nombre = equipo?.Nombre?.Trim();
        var integrantes = (equipo?.Integrantes ?? []).Select(i => i?.Trim() ?? "").Where(i => i.Length > 0).ToList();
        if (string.IsNullOrEmpty(nombre))
        {
            errores[campo + ".nombre"] = ["Falta el nombre del equipo"];
        }

        var avatar = equipo?.Avatar?.Trim().ToLowerInvariant();
        if (!string.IsNullOrEmpty(avatar) && !Apariencia.Avatares.Contains(avatar))
        {
            errores[campo + ".avatar"] = [$"Avatar desconocido: {avatar}"];
        }

        var color = equipo?.Color?.Trim().ToLowerInvariant();
        if (!string.IsNullOrEmpty(color) && !Apariencia.Colores.Contains(color))
        {
            errores[campo + ".color"] = [$"Color desconocido: {color}"];
        }

        // Los integrantes son opcionales: sin ellos responde el equipo con su nombre (R-CTL-02). Avatar y color también (D-48).
        return string.IsNullOrEmpty(nombre) ? null : new EquipoConfig(nombre, integrantes, Vacio(avatar), Vacio(color));
    }

    private static string? Vacio(string? valor) => string.IsNullOrEmpty(valor) ? null : valor;

    /// <summary>D-48: los equipos no repiten avatar ni color. Lo que no se eligió se completa con el de por defecto del equipo, o con
    /// el primero libre si el rival ya lo tomó; así el tablero nunca muestra dos equipos iguales.</summary>
    private static (EquipoConfig A, EquipoConfig B) Apariencias(EquipoConfig a, EquipoConfig b, Dictionary<string, string[]> errores)
    {
        if (a.Avatar is not null && a.Avatar == b.Avatar)
        {
            errores["equipoB.avatar"] = ["Los equipos no pueden tener el mismo avatar"];
        }

        if (a.Color is not null && a.Color == b.Color)
        {
            errores["equipoB.color"] = ["Los equipos no pueden tener el mismo color"];
        }

        var avatarA = Libre(a.Avatar, Apariencia.Avatares, b.Avatar, Apariencia.AvatarPorDefecto(Domain.Equipo.A));
        var avatarB = Libre(b.Avatar, Apariencia.Avatares, avatarA, Apariencia.AvatarPorDefecto(Domain.Equipo.B));
        var colorA = Libre(a.Color, Apariencia.Colores, b.Color, Apariencia.ColorPorDefecto(Domain.Equipo.A));
        var colorB = Libre(b.Color, Apariencia.Colores, colorA, Apariencia.ColorPorDefecto(Domain.Equipo.B));
        return (a with { Avatar = avatarA, Color = colorA }, b with { Avatar = avatarB, Color = colorB });
    }

    private static string Libre(string? pedido, IReadOnlyList<string> lista, string? ocupado, string porDefecto) =>
        pedido ?? (porDefecto != ocupado ? porDefecto : lista.First(v => v != ocupado));
}

internal sealed record SolicitudEquipo(string? Nombre, IReadOnlyList<string?>? Integrantes, string? Avatar = null, string? Color = null);

internal sealed record SolicitudPartida(SolicitudEquipo? EquipoA, SolicitudEquipo? EquipoB, IReadOnlyList<int>? Multiplicadores, bool? OrdenAleatorio = null, bool? ModoManual = null, int? CiclosMuerteSubita = null, string? Musica = null);
