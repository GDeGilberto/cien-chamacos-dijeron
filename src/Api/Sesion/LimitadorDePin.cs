namespace CienChamacos.Api.Sesion;

/// <summary>
/// Rate limit del PIN (A3, docs/06-contratos.md): 5 fallos en 1 minuto desde la misma IP y el siguiente intento
/// devuelve 429 hasta que el fallo más viejo salga de la ventana.
/// <para>Cada intento aparta un lugar con <see cref="IntentarConsumir"/> (revisar y apartar bajo el mismo lock), así
/// varios intentos en paralelo no pueden pasar del límite. Si el PIN resulta correcto, <see cref="Devolver"/> libera ese lugar.</para>
/// </summary>
internal sealed class LimitadorDePin(TimeProvider tiempo)
{
    public const int FallosPermitidos = 5;
    public static readonly TimeSpan Ventana = TimeSpan.FromMinutes(1);

    private const int LimpiarDesde = 1024;

    private readonly Lock _candado = new();
    private readonly Dictionary<string, List<DateTimeOffset>> _intentos = new(StringComparer.Ordinal);

    /// <summary>
    /// Si quedan intentos, aparta uno (cuenta como fallo hasta que se devuelva) y devuelve su ficha.
    /// Si no, devuelve null y cuánto falta para volver a intentar.
    /// </summary>
    public DateTimeOffset? IntentarConsumir(string clave, out TimeSpan reintentarEn)
    {
        var ahora = tiempo.GetUtcNow();
        lock (_candado)
        {
            reintentarEn = TimeSpan.Zero;
            if (_intentos.Count >= LimpiarDesde)
            {
                foreach (var vieja in _intentos.Where(p => Purgar(p.Value, ahora) == 0).Select(p => p.Key).ToList())
                {
                    _intentos.Remove(vieja);
                }
            }

            if (!_intentos.TryGetValue(clave, out var lista))
            {
                lista = [];
                _intentos[clave] = lista;
            }

            if (Purgar(lista, ahora) >= FallosPermitidos)
            {
                reintentarEn = lista[0] + Ventana - ahora;
                return null;
            }

            lista.Add(ahora);
            return ahora;
        }
    }

    /// <summary>El intento fue correcto: ya no cuenta como fallo.</summary>
    public void Devolver(string clave, DateTimeOffset ficha)
    {
        lock (_candado)
        {
            if (_intentos.TryGetValue(clave, out var lista))
            {
                lista.Remove(ficha);
            }
        }
    }

    private static int Purgar(List<DateTimeOffset> lista, DateTimeOffset ahora)
    {
        lista.RemoveAll(t => ahora - t >= Ventana);
        return lista.Count;
    }
}
