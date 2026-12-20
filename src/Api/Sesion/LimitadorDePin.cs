namespace CienChamacos.Api.Sesion;

/// <summary>
/// Rate limit del PIN (A3, docs/06-contratos.md): por defecto 5 fallos en 1 minuto desde la misma clave y el siguiente
/// intento devuelve 429 hasta que el fallo más viejo salga de la ventana. Se usa por IP y, con otros valores, por rol (M2).
/// <para>Cada intento aparta un lugar con <see cref="IntentarConsumir"/> (revisar y apartar bajo el mismo lock), así
/// varios intentos en paralelo no pueden pasar del límite. Si el PIN resulta correcto, <see cref="Devolver"/> libera ese lugar.</para>
/// </summary>
internal sealed class LimitadorDePin(TimeProvider tiempo, int fallosPermitidos = LimitadorDePin.FallosPorIp, TimeSpan? ventana = null)
{
    public const int FallosPorIp = 5;
    public static readonly TimeSpan VentanaPorIp = TimeSpan.FromMinutes(1);

    private readonly TimeSpan _ventana = ventana ?? VentanaPorIp;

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

            if (Purgar(lista, ahora) >= fallosPermitidos)
            {
                reintentarEn = lista[0] + _ventana - ahora;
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

    private int Purgar(List<DateTimeOffset> lista, DateTimeOffset ahora)
    {
        lista.RemoveAll(t => ahora - t >= _ventana);
        return lista.Count;
    }
}

/// <summary>
/// Los dos límites del PIN (A3): por IP (5 fallos/minuto) y global por rol (M2: 30 fallos/10 minutos sumando todas
/// las IP, para que quien tenga muchas direcciones no multiplique sus intentos contra un PIN de 4 dígitos).
/// </summary>
internal sealed class LimitesDePin(TimeProvider tiempo, Microsoft.Extensions.Options.IOptions<CienChamacos.Infrastructure.OpcionesDelJuego> opciones)
{
    public const int FallosPorRol = 30;
    public const int FallosPorCodigo = 10;
    public static readonly TimeSpan VentanaPorRol = TimeSpan.FromMinutes(10);

    public LimitadorDePin PorIp { get; } = new(tiempo);

    public LimitadorDePin PorRol { get; } = new(tiempo, FallosPorRol, VentanaPorRol);

    /// <summary>Códigos de sala: 10 fallos/minuto por IP. Sin tope global, para que un atacante no deje fuera a las demás salas (ADR 0018).</summary>
    public LimitadorDePin PorCodigo { get; } = new(tiempo, FallosPorCodigo);

    /// <summary>Cuentas (ADR 0018): 10 peticiones por minuto por IP.</summary>
    public LimitadorDePin PorCuenta { get; } = new(tiempo, FallosPorCodigo);

    /// <summary>Correos que mandan código: 3 cada 10 minutos por dirección, para no llenarle la bandeja a nadie.</summary>
    public LimitadorDePin PorCorreo { get; } = new(tiempo, 3, TimeSpan.FromMinutes(10));

    /// <summary>Tope global de correos de cuenta por hora (<c>Juego:CorreosMaxPorHora</c>), sumando a todos los visitantes. Null si está apagado.</summary>
    public LimitadorDePin? CorreosPorHora { get; } = opciones.Value.CorreosMaxPorHora > 0 ? new(tiempo, opciones.Value.CorreosMaxPorHora, TimeSpan.FromHours(1)) : null;

    /// <summary>Contraseñas de confirmación de las acciones sensibles de la cuenta (R-ADM-11): 5 intentos cada 10 minutos por cuenta que actúa.</summary>
    public LimitadorDePin PorConfirmacion { get; } = new(tiempo, 5, TimeSpan.FromMinutes(10));

    /// <summary>Pantallas que piden vincularse: 10 por minuto por IP.</summary>
    public LimitadorDePin PorVinculoPedido { get; } = new(tiempo, FallosPorCodigo);

    /// <summary>Números de pantalla mal escritos: 10 por minuto por IP (R-SAL-10).</summary>
    public LimitadorDePin PorVinculoFallido { get; } = new(tiempo, FallosPorCodigo);
}

