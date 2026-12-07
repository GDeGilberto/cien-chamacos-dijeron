using System.Security.Cryptography;

namespace CienChamacos.Application;

/// <summary>
/// Fuente de azar que se decide FUERA del motor (D-43), como la moneda: el motor sigue puro y reproducible porque lo que se
/// baraja queda guardado en la copia de preguntas de la partida. En pruebas se inyecta una semilla fija.
/// </summary>
public interface IAzar
{
    /// <summary>Entero uniforme en [0, <paramref name="maximoExclusivo"/>).</summary>
    int Siguiente(int maximoExclusivo);
}

/// <summary>Azar criptográfico del sistema: no es predecible ni repetible.</summary>
public sealed class AzarCriptografico : IAzar
{
    public static AzarCriptografico Instancia { get; } = new();

    public int Siguiente(int maximoExclusivo) => RandomNumberGenerator.GetInt32(maximoExclusivo);
}

/// <summary>Azar repetible con semilla, solo para pruebas.</summary>
public sealed class AzarConSemilla(int semilla) : IAzar
{
    private readonly Random _random = new(semilla);

    public int Siguiente(int maximoExclusivo) => _random.Next(maximoExclusivo);
}

public static class Barajador
{
    /// <summary>Fisher-Yates. Devuelve una lista nueva; la original no se toca.</summary>
    public static List<T> Barajar<T>(IEnumerable<T> elementos, IAzar azar)
    {
        ArgumentNullException.ThrowIfNull(elementos);
        ArgumentNullException.ThrowIfNull(azar);
        var lista = elementos.ToList();
        for (var i = lista.Count - 1; i > 0; i--)
        {
            var j = azar.Siguiente(i + 1);
            (lista[i], lista[j]) = (lista[j], lista[i]);
        }

        return lista;
    }
}
