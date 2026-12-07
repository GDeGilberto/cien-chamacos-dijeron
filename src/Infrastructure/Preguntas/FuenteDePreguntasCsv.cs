using System.Globalization;
using System.Text;
using CienChamacos.Application;
using CienChamacos.Domain;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace CienChamacos.Infrastructure.Preguntas;

/// <summary>
/// Preguntas de un CSV en el servidor: <c>id,categoria,pregunta,respuesta1,puntos1,...,respuesta8,puntos8</c>.
/// Cada pregunta necesita de 3 a 8 respuestas (R-PRG-01) sin puntos repetidos (D-08); se ordenan por puntos y se numeran 1..N.
/// Las preguntas inválidas se descartan y se reporta su línea; las demás se usan.
/// </summary>
public sealed partial class FuenteDePreguntasCsv(
    IOptions<OpcionesDelJuego> opciones,
    ILogger<FuenteDePreguntasCsv> logger) : IFuenteDePreguntas
{
    public const int MinimoRespuestas = 3;
    public const int MaximoRespuestas = 8;
    public const int ColumnasFijas = 3;

    /// <summary>Límites de longitud (D-40): protegen el tablero y el archivo. Aplican igual al leer, al editar y al importar.</summary>
    public const int MaximoId = 20;
    public const int MaximoCategoria = 40;
    public const int MaximoPregunta = 200;
    public const int MaximoRespuesta = 80;

    /// <summary>Una sola operación sobre preguntas.csv a la vez: lo toman el lector de cada partida y el banco que lo edita (D-40).</summary>
    public static SemaphoreSlim CerrojoDelArchivo { get; } = new(1, 1);

    public async Task<IReadOnlyList<Pregunta>> CargarAsync(CancellationToken ct)
    {
        var ruta = opciones.Value.PreguntasCsv;
        if (!File.Exists(ruta))
        {
            LogSinArchivo(logger, ruta);
            return [];
        }

        string contenido;
        await CerrojoDelArchivo.WaitAsync(ct);
        try
        {
            contenido = await File.ReadAllTextAsync(ruta, Encoding.UTF8, ct);
        }
        finally
        {
            CerrojoDelArchivo.Release();
        }

        var resultado = Leer(contenido);
        foreach (var error in resultado.Errores)
        {
            LogErrorDeLinea(logger, ruta, error.Linea, error.Mensaje);
        }

        return resultado.Preguntas;
    }

    /// <summary>Lee el contenido de un CSV. No lanza: lo inválido sale en <see cref="ResultadoCsv.Errores"/>.</summary>
    public static ResultadoCsv Leer(string contenido)
    {
        ArgumentNullException.ThrowIfNull(contenido);
        var preguntas = new List<Pregunta>();
        var errores = new List<ErrorCsv>();
        var ids = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        foreach (var (linea, campos) in Registros(contenido.TrimStart('﻿')))
        {
            if (campos.All(string.IsNullOrWhiteSpace))
            {
                continue;
            }

            if (preguntas.Count == 0 && errores.Count == 0 && campos[0].Trim().Equals("id", StringComparison.OrdinalIgnoreCase))
            {
                continue; // encabezado
            }

            var error = Validar(campos, out var pregunta);
            if (error is null && !ids.Add(pregunta!.Id))
            {
                error = $"El id {pregunta.Id} está repetido";
            }

            if (error is null)
            {
                preguntas.Add(pregunta!);
            }
            else
            {
                errores.Add(new ErrorCsv(linea, error));
            }
        }

        return new ResultadoCsv(preguntas, errores);
    }

    /// <summary>La validación de una pregunta (R-PRG-01, D-08 y límites). La usan el lector del CSV y el editor: un solo criterio.
    /// Devuelve el motivo del rechazo o null si es válida.</summary>
    public static string? Validar(IReadOnlyList<string> campos, out Pregunta? pregunta)
    {
        pregunta = null;
        var c = campos.Select(x => x.Trim()).ToList();
        if (c.Count < ColumnasFijas || c.Take(ColumnasFijas).Any(string.IsNullOrEmpty))
        {
            return "Faltan id, categoría o pregunta";
        }

        if (c[0].Length > MaximoId || c[1].Length > MaximoCategoria || c[2].Length > MaximoPregunta)
        {
            return $"Id, categoría o pregunta demasiado largos (máximo {MaximoId}, {MaximoCategoria} y {MaximoPregunta} caracteres)";
        }

        if (c.Count > ColumnasFijas + (2 * MaximoRespuestas) && c.Skip(ColumnasFijas + (2 * MaximoRespuestas)).Any(x => x.Length > 0))
        {
            return $"Más de {MaximoRespuestas} respuestas (R-PRG-01)";
        }

        var respuestas = new List<(string Texto, int Puntos)>();
        for (var i = ColumnasFijas; i < Math.Min(c.Count, ColumnasFijas + (2 * MaximoRespuestas)); i += 2)
        {
            var texto = c[i];
            var puntos = i + 1 < c.Count ? c[i + 1] : "";
            if (texto.Length == 0 && puntos.Length == 0)
            {
                continue;
            }

            var n = ((i - ColumnasFijas) / 2) + 1;
            if (texto.Length == 0 || puntos.Length == 0)
            {
                return $"La respuesta {n} necesita texto y puntos";
            }

            if (!int.TryParse(puntos, NumberStyles.None, CultureInfo.InvariantCulture, out var valor) || valor <= 0)
            {
                return $"Los puntos de la respuesta {n} deben ser un entero positivo";
            }

            if (texto.Length > MaximoRespuesta)
            {
                return $"La respuesta {n} pasa de {MaximoRespuesta} caracteres";
            }

            respuestas.Add((texto, valor));
        }

        if (respuestas.Count is < MinimoRespuestas or > MaximoRespuestas)
        {
            return $"Tiene {respuestas.Count} respuestas; deben ser de {MinimoRespuestas} a {MaximoRespuestas} (R-PRG-01)";
        }

        var repetidos = respuestas.GroupBy(r => r.Puntos).Where(g => g.Count() > 1).Select(g => g.Key).ToList();
        if (repetidos.Count > 0)
        {
            return $"Dos respuestas valen {repetidos[0]} puntos; no se permiten puntos repetidos (D-08)";
        }

        var ordenadas = respuestas
            .OrderByDescending(r => r.Puntos)
            .Select((r, indice) => new Respuesta(indice + 1, r.Texto, r.Puntos))
            .ToList();
        pregunta = new Pregunta(c[0], c[1], c[2], ordenadas);
        return null;
    }

    /// <summary>CSV estilo RFC 4180: comas, comillas dobles y saltos de línea dentro de comillas.</summary>
    private static IEnumerable<(int Linea, List<string> Campos)> Registros(string texto)
    {
        var campos = new List<string>();
        var campo = new StringBuilder();
        var enComillas = false;
        var linea = 1;
        var inicio = 1;

        for (var i = 0; i < texto.Length; i++)
        {
            var ch = texto[i];
            if (enComillas)
            {
                if (ch == '"' && i + 1 < texto.Length && texto[i + 1] == '"')
                {
                    campo.Append('"');
                    i++;
                }
                else if (ch == '"')
                {
                    enComillas = false;
                }
                else
                {
                    if (ch == '\n')
                    {
                        linea++;
                    }

                    campo.Append(ch);
                }

                continue;
            }

            switch (ch)
            {
                case '"':
                    enComillas = true;
                    break;
                case ',':
                    campos.Add(campo.ToString());
                    campo.Clear();
                    break;
                case '\r':
                    break;
                case '\n':
                    campos.Add(campo.ToString());
                    campo.Clear();
                    yield return (inicio, campos);
                    campos = [];
                    linea++;
                    inicio = linea;
                    break;
                default:
                    campo.Append(ch);
                    break;
            }
        }

        if (campo.Length > 0 || campos.Count > 0)
        {
            campos.Add(campo.ToString());
            yield return (inicio, campos);
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "No existe el CSV de preguntas {Ruta}")]
    private static partial void LogSinArchivo(ILogger logger, string ruta);

    [LoggerMessage(Level = LogLevel.Warning, Message = "{Ruta}, línea {Linea}: {Mensaje}. La pregunta se descarta")]
    private static partial void LogErrorDeLinea(ILogger logger, string ruta, int linea, string mensaje);
}

public sealed record ErrorCsv(int Linea, string Mensaje);

public sealed record ResultadoCsv(IReadOnlyList<Pregunta> Preguntas, IReadOnlyList<ErrorCsv> Errores);
