using CienChamacos.Application;
using CienChamacos.Domain;

namespace CienChamacos.Api.Partidas;

/// <summary><c>/api/partida/actual</c> y <c>POST /api/partidas</c> (docs/06-contratos.md).</summary>
internal static class EndpointsDePartidas
{
    public const string PoliticaStaff = "Staff";

    public static void MapPartidas(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/partida/actual", async (ILogDeEventos log, CancellationToken ct) =>
        {
            var activas = await log.PartidasActivasAsync(ct);
            return activas.Count == 0 ? Results.NotFound() : Results.Ok(new { partidaId = activas[0] });
        });

        app.MapPost("/api/partidas", CrearAsync).RequireAuthorization(PoliticaStaff);
    }

    private static async Task<IResult> CrearAsync(SolicitudPartida solicitud, IServicioDePartidas servicio, CancellationToken ct)
    {
        var errores = new Dictionary<string, string[]>();
        var a = Equipo(solicitud.EquipoA, "equipoA", errores);
        var b = Equipo(solicitud.EquipoB, "equipoB", errores);
        var multiplicadores = solicitud.Multiplicadores ?? [.. ConfigPartida.MultiplicadoresPorDefecto];
        if (multiplicadores.Count == 0 || multiplicadores.Any(m => m <= 0))
        {
            errores["multiplicadores"] = ["Al menos una ronda, con multiplicadores positivos"];
        }

        if (solicitud.CiclosMuerteSubita is < 1 or > 10)
        {
            errores["ciclosMuerteSubita"] = ["Entre 1 y 10 ciclos, o sin valor para no cambiar nunca la pregunta"];
        }

        if (errores.Count > 0 || a is null || b is null)
        {
            return Results.ValidationProblem(errores);
        }

        var config = new ConfigPartida(a, b, multiplicadores, Tiempos.PorDefecto, solicitud.ModoManual ?? true, solicitud.CiclosMuerteSubita); // D-44: sin relojes por defecto
        var partidaId = await servicio.CrearAsync(config, solicitud.OrdenAleatorio ?? true, ct);
        return Results.Created($"/api/partidas/{partidaId}", new { partidaId });
    }

    private static EquipoConfig? Equipo(SolicitudEquipo? equipo, string campo, Dictionary<string, string[]> errores)
    {
        var nombre = equipo?.Nombre?.Trim();
        var integrantes = (equipo?.Integrantes ?? []).Select(i => i?.Trim() ?? "").Where(i => i.Length > 0).ToList();
        if (string.IsNullOrEmpty(nombre))
        {
            errores[campo + ".nombre"] = ["Falta el nombre del equipo"];
        }

        // Los integrantes son opcionales: sin ellos responde el equipo con su nombre (R-CTL-02).
        return string.IsNullOrEmpty(nombre) ? null : new EquipoConfig(nombre, integrantes);
    }
}

internal sealed record SolicitudEquipo(string? Nombre, IReadOnlyList<string?>? Integrantes);

internal sealed record SolicitudPartida(SolicitudEquipo? EquipoA, SolicitudEquipo? EquipoB, IReadOnlyList<int>? Multiplicadores, bool? OrdenAleatorio = null, bool? ModoManual = null, int? CiclosMuerteSubita = null);
