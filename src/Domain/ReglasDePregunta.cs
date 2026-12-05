namespace CienChamacos.Domain;

/// <summary>Validación y armado de preguntas (R-PRG-01, D-08). La usan el lector del CSV y el motor al EMPEZAR.</summary>
public static class ReglasDePregunta
{
    public const int MinimoRespuestas = 3;
    public const int MaximoRespuestas = 8;

    /// <summary>Arma una pregunta numerando las respuestas 1..N de más a menos puntos (R-PRG-01).
    /// Devuelve el error si no cumple; la pregunta es null en ese caso.</summary>
    public static (Pregunta? Pregunta, string? Error) Crear(
        string id, string categoria, string texto, IReadOnlyList<(string Texto, int Puntos)> respuestas)
    {
        ArgumentNullException.ThrowIfNull(respuestas);
        var numeradas = respuestas
            .OrderByDescending(r => r.Puntos)
            .Select((r, i) => new Respuesta(i + 1, r.Texto, r.Puntos))
            .ToList();
        var pregunta = new Pregunta(id, categoria, texto, numeradas);
        var error = Validar(pregunta);
        return error is null ? (pregunta, null) : (null, error);
    }

    /// <summary>Null si la pregunta se puede jugar; si no, el motivo.</summary>
    public static string? Validar(Pregunta pregunta)
    {
        ArgumentNullException.ThrowIfNull(pregunta);
        var r = pregunta.Respuestas;
        if (r.Count is < MinimoRespuestas or > MaximoRespuestas)
        {
            return $"La pregunta {pregunta.Id} tiene {r.Count} respuestas; deben ser de {MinimoRespuestas} a {MaximoRespuestas}.";
        }

        for (var i = 0; i < r.Count; i++)
        {
            if (r[i].Numero != i + 1 || (i > 0 && r[i].Puntos >= r[i - 1].Puntos))
            {
                return $"La pregunta {pregunta.Id} debe numerar sus respuestas 1..N de más a menos puntos, sin puntos repetidos (D-08).";
            }

            if (r[i].Puntos <= 0 || string.IsNullOrWhiteSpace(r[i].Texto))
            {
                return $"La pregunta {pregunta.Id} tiene una respuesta vacía o sin puntos.";
            }
        }

        return null;
    }
}
