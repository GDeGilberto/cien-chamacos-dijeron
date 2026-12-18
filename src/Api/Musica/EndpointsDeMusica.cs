using CienChamacos.Api.Partidas;
using CienChamacos.Infrastructure.Musica;

namespace CienChamacos.Api.Musica;

/// <summary>
/// <c>/api/musica</c> (D-49, docs/06-contratos.md): catálogo de canciones, descarga a pedido del staff y archivo para el tablero.
/// Descargar o borrar música no afecta a la partida en curso, así que no se bloquea con una partida activa.
/// <para>La canción por defecto viaja en el repo y sale por la ruta estática <c>/musica/deck-the-halls.opus</c> (carpeta
/// <c>web/public</c> del front, copiada a <c>wwwroot</c>); este API no la sirve (404): el cliente usa esa ruta para ella.</para>
/// </summary>
internal static class EndpointsDeMusica
{
    /// <summary>Ruta estática de la canción por defecto (la sirve el sitio, no este API).</summary>
    public const string RutaEstaticaDeLaDefault = "/musica/deck-the-halls.opus";

    public static void MapMusica(this IEndpointRouteBuilder app)
    {
        var grupo = app.MapGroup("/api/musica");

        grupo.MapGet("", (ServicioDeMusica musica, HttpResponse respuesta) =>
        {
            respuesta.Headers.CacheControl = "no-store";
            return Results.Ok(musica.Listar().Select(Dto));
        });

        grupo.MapPost("/{id}/descargar", async (string id, ServicioDeMusica musica, HttpResponse respuesta, CancellationToken ct) =>
        {
            respuesta.Headers.CacheControl = "no-store";
            var r = await musica.DescargarAsync(id, ct);
            return r.Estado switch
            {
                EstadoDeMusica.Ok => Results.Ok(Dto(r.Pista!)),
                EstadoDeMusica.Desconocida => Results.NotFound(new { error = r.Motivo }),
                EstadoDeMusica.EnCurso => Results.Conflict(new { error = r.Motivo }),
                _ => Results.Json(new { error = r.Motivo }, statusCode: StatusCodes.Status502BadGateway),
            };
        }).RequireAuthorization(EndpointsDePartidas.PoliticaServidor);

        grupo.MapDelete("/{id}", async (string id, ServicioDeMusica musica, CancellationToken ct) =>
        {
            var r = await musica.EliminarAsync(id, ct);
            return r.Estado switch
            {
                EstadoDeMusica.Ok => Results.NoContent(),
                EstadoDeMusica.Desconocida => Results.NotFound(new { error = r.Motivo }),
                EstadoDeMusica.EnCurso => Results.Conflict(new { error = r.Motivo }),
                _ => Results.BadRequest(new { error = r.Motivo }),
            };
        }).RequireAuthorization(EndpointsDePartidas.PoliticaServidor);

        // Público: el tablero no tiene sesión. El id se busca en el catálogo; la ruta nunca sale de texto del cliente.
        grupo.MapGet("/{id}/archivo", (string id, ServicioDeMusica musica, HttpResponse respuesta) =>
        {
            var ruta = musica.RutaDeArchivo(id);
            if (ruta is null)
            {
                return Results.NotFound();
            }

            respuesta.Headers.CacheControl = "public, max-age=3600";
            return Results.File(ruta, TipoDeContenido(ruta), enableRangeProcessing: true);
        });
    }

    internal static string TipoDeContenido(string ruta) => Path.GetExtension(ruta).ToLowerInvariant() switch
    {
        ".mp3" => "audio/mpeg",
        ".ogg" or ".opus" => "audio/ogg",
        _ => "application/octet-stream",
    };

    private static object Dto(PistaConEstado e) => new
    {
        id = e.Pista.Id,
        titulo = e.Pista.Titulo,
        autor = e.Pista.Autor,
        licencia = e.Pista.Licencia,
        urlLicencia = e.Pista.UrlLicencia,
        requiereAtribucion = e.Pista.RequiereAtribucion,
        atribucion = e.Pista.Atribucion,
        tematica = e.Pista.Tematica,
        duracionSegundos = e.Pista.DuracionSegundos,
        fuente = e.Pista.Fuente,
        url = e.Pista.Url,
        bytes = e.Pista.Bytes,
        vozNoVerificada = e.Pista.VozNoVerificada,
        descripcion = e.Pista.Descripcion,
        porDefecto = e.Pista.PorDefecto,
        descargada = e.Descargada,
    };
}
