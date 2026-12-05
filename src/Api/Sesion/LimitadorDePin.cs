namespace CienChamacos.Api.Sesion;

/// <summary>
/// Rate limit del PIN (A3, docs/06-contratos.md): tras 5 fallos en 1 minuto desde la misma IP,
/// el siguiente intento devuelve 429 hasta que el fallo más viejo salga de la ventana.
/// </summary>
internal sealed class LimitadorDePin(TimeProvider tiempo)
{
    public const int FallosPermitidos = 5;
    public static readonly TimeSpan Ventana = TimeSpan.FromMinutes(1);

    private const int LimpiarDesde = 1024;

    private readonly Lock _candado = new();
    private readonly Dictionary<string, Queue<DateTimeOffset>> _fallos = new(StringComparer.Ordinal);

    /// <summary>Si la clave ya agotó sus intentos; en ese caso devuelve cuánto falta para volver a intentar.</summary>
    public bool Bloqueado(string clave, out TimeSpan reintentarEn)
    {
        var ahora = tiempo.GetUtcNow();
        lock (_candado)
        {
            reintentarEn = TimeSpan.Zero;
            if (!_fallos.TryGetValue(clave, out var cola))
            {
                return false;
            }

            Purgar(cola, ahora);
            if (cola.Count < FallosPermitidos)
            {
                return false;
            }

            reintentarEn = cola.Peek() + Ventana - ahora;
            return true;
        }
    }

    public void RegistrarFallo(string clave)
    {
        var ahora = tiempo.GetUtcNow();
        lock (_candado)
        {
            if (_fallos.Count >= LimpiarDesde)
            {
                foreach (var vieja in _fallos.Where(p => { Purgar(p.Value, ahora); return p.Value.Count == 0; }).Select(p => p.Key).ToList())
                {
                    _fallos.Remove(vieja);
                }
            }

            if (!_fallos.TryGetValue(clave, out var cola))
            {
                cola = new Queue<DateTimeOffset>();
                _fallos[clave] = cola;
            }

            cola.Enqueue(ahora);
        }
    }

    private static void Purgar(Queue<DateTimeOffset> cola, DateTimeOffset ahora)
    {
        while (cola.Count > 0 && ahora - cola.Peek() >= Ventana)
        {
            cola.Dequeue();
        }
    }
}
