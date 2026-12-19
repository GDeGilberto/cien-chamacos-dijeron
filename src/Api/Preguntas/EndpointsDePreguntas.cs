using System.Text;
using CienChamacos.Api.Administracion;
using CienChamacos.Domain;
using CienChamacos.Infrastructure.Preguntas;

namespace CienChamacos.Api.Preguntas;

/// <summary>
/// <c>/api/preguntas</c> (D-40, docs/06-contratos.md): ver y editar el CSV de preguntas. Solo el rol Staff: traen las respuestas,
/// y el tablero y el presentador no deben verlas (A-anti-fuga). Los cambios aplican desde la siguiente partida (D-34).
/// </summary>
internal static class EndpointsDePreguntas
{
    public static void MapPreguntas(this IEndpointRouteBuilder app)
    {
        // El banco de preguntas es del servidor: lo administran los admin (R-ADM-03), no quien tenga el PIN ni un árbitro de sala.
        var grupo = app.MapGroup("/api/preguntas").RequireAuthorization(PoliticasDeAdministracion.Admin);

        grupo.MapGet("", async (BancoDePreguntas banco, HttpResponse respuesta, CancellationToken ct) =>
        {
            respuesta.Headers.CacheControl = "no-store";
            var lista = await banco.ListarAsync(ct);
            return Results.Ok(new
            {
                preguntas = lista.Preguntas.Select(Dto),
                descartadas = lista.Descartadas,
                total = lista.Preguntas.Count,
                minimoParaEmpezar = BancoDePreguntas.MinimoParaEmpezar,
                advertencia = lista.Advertencia,
            });
        });

        grupo.MapPost("", async (SolicitudDePregunta solicitud, BancoDePreguntas banco, CancellationToken ct) =>
            Respuesta(await banco.CrearAsync(solicitud.Categoria, solicitud.Pregunta, solicitud.Respuestas, ct), creada: true));

        grupo.MapPut("/{id}", async (string id, SolicitudDePregunta solicitud, BancoDePreguntas banco, CancellationToken ct) =>
            Respuesta(await banco.EditarAsync(id, solicitud.Categoria, solicitud.Pregunta, solicitud.Respuestas, ct), creada: false));

        grupo.MapDelete("/{id}", async (string id, BancoDePreguntas banco, CancellationToken ct) =>
            Respuesta(await banco.EliminarAsync(id, ct), creada: false));

        // D-42: el orden manual y "revolver" reescriben el CSV con las mismas garantías (cerrojo, respaldo, escritura atómica).
        grupo.MapPut("/orden", async (SolicitudDeOrden solicitud, BancoDePreguntas banco, HttpResponse respuesta, CancellationToken ct) =>
        {
            respuesta.Headers.CacheControl = "no-store";
            return Orden(await banco.ReordenarAsync(solicitud?.Ids, ct));
        });

        grupo.MapPost("/revolver", async (BancoDePreguntas banco, HttpResponse respuesta, CancellationToken ct) =>
        {
            respuesta.Headers.CacheControl = "no-store";
            return Orden(await banco.RevolverAsync(ct));
        });

        grupo.MapPost("/importar", ImportarAsync);

        grupo.MapGet("/exportar", async (BancoDePreguntas banco, HttpResponse respuesta, CancellationToken ct) =>
        {
            respuesta.Headers.CacheControl = "no-store";
            var csv = await banco.ExportarAsync(ct);
            return Results.File(new UTF8Encoding(false).GetBytes(csv), "text/csv; charset=utf-8", "preguntas.csv");
        });
    }

    private static async Task<IResult> ImportarAsync(HttpRequest peticion, BancoDePreguntas banco, string? modo, bool? aplicar, CancellationToken ct)
    {
        if (!Enum.TryParse<ModoDeImportacion>(modo ?? nameof(ModoDeImportacion.Combinar), ignoreCase: true, out var modoElegido))
        {
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["modo"] = ["El modo debe ser reemplazar o combinar"] });
        }

        if (peticion.ContentLength > BancoDePreguntas.MaximoBytesDeImportacion)
        {
            return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);
        }

        using var memoria = new MemoryStream();
        var buffer = new byte[16 * 1024];
        int leidos;
        while ((leidos = await peticion.Body.ReadAsync(buffer, ct)) > 0)
        {
            if (memoria.Length + leidos > BancoDePreguntas.MaximoBytesDeImportacion)
            {
                return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);
            }

            memoria.Write(buffer, 0, leidos);
        }

        var contenido = new UTF8Encoding(false).GetString(memoria.ToArray());
        var resultado = await banco.ImportarAsync(contenido, modoElegido, aplicar ?? false, ct);
        return Results.Ok(new
        {
            modo = resultado.Modo,
            aplicado = resultado.Aplicado,
            validas = resultado.Validas,
            invalidas = resultado.Invalidas,
            errores = resultado.Errores,
            nuevas = resultado.Nuevas,
            actualizadas = resultado.Actualizadas,
            totalResultante = resultado.TotalResultante,
            advertencia = resultado.Advertencia,
            motivo = resultado.Motivo,
        });
    }

    private static IResult Respuesta(ResultadoDeEdicion r, bool creada) => r.Estado switch
    {
        EstadoDeEdicion.Ok => creada
            ? Results.Created($"/api/preguntas/{Uri.EscapeDataString(r.Pregunta!.Id)}", Cuerpo(r))
            : Results.Ok(Cuerpo(r)),
        EstadoDeEdicion.NoExiste => Results.NotFound(new { error = r.Motivo }),
        EstadoDeEdicion.BancoLleno => Results.Conflict(new { error = r.Motivo }),
        _ => Results.ValidationProblem(new Dictionary<string, string[]> { ["pregunta"] = [r.Motivo ?? "Pregunta inválida"] }),
    };

    private static IResult Orden(ResultadoDeOrden r) => r.Estado switch
    {
        EstadoDeOrden.Ok => Results.Ok(new { preguntas = r.Preguntas.Select(Dto), total = r.Preguntas.Count, advertencia = r.Advertencia }),
        EstadoDeOrden.Cambio => Results.Conflict(new { error = r.Motivo }),
        _ => Results.ValidationProblem(new Dictionary<string, string[]> { ["ids"] = [r.Motivo ?? "Lista de ids inválida"] }),
    };

    private static object Cuerpo(ResultadoDeEdicion r) => new { pregunta = Dto(r.Pregunta!), total = r.Total, advertencia = r.Advertencia };

    private static object Dto(Pregunta p) => new
    {
        id = p.Id,
        categoria = p.Categoria,
        pregunta = p.Texto,
        respuestas = p.Respuestas.Select(x => new { numero = x.Numero, texto = x.Texto, puntos = x.Puntos }),
    };
}

internal sealed record SolicitudDePregunta(string? Categoria, string? Pregunta, IReadOnlyList<RespuestaEditable>? Respuestas);

internal sealed record SolicitudDeOrden(IReadOnlyList<string>? Ids);
