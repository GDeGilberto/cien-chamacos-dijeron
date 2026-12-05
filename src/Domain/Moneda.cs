namespace CienChamacos.Domain;

/// <summary>Sorteo determinista (D-31): FNV-1a de los bytes del commandId; par = A, impar = B.
/// El mismo comando siempre da el mismo resultado, y el resultado queda en el evento.</summary>
public static class Moneda
{
    public static Equipo Lanzar(Guid semilla)
    {
        const uint primo = 16777619;
        var hash = 2166136261;
        foreach (var b in semilla.ToByteArray())
        {
            hash = unchecked((hash ^ b) * primo);
        }

        return hash % 2 == 0 ? Equipo.A : Equipo.B;
    }
}
