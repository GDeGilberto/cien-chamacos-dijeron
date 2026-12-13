using CienChamacos.Infrastructure;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Options;

namespace CienChamacos.Api.TiempoReal;

/// <summary>
/// Frenos del hub para abrirlo a internet: tope de conexiones (total y por IP) y de llamadas por conexión.
/// El tamaño de cada mensaje se limita aparte, en las opciones de SignalR (<c>Juego:TamanoMaximoDeMensaje</c>).
/// </summary>
internal sealed partial class LimitesDelHub(
    TimeProvider tiempo,
    IOptions<OpcionesDelJuego> opciones,
    ILogger<LimitesDelHub> logger) : IHubFilter
{
    public static readonly TimeSpan Ventana = TimeSpan.FromSeconds(10);

    private readonly Lock _candado = new();
    private readonly Dictionary<string, Conexion> _conexiones = new(StringComparer.Ordinal);
    private readonly Dictionary<string, int> _porIp = new(StringComparer.Ordinal);

    private long _conexionesRechazadas;
    private long _llamadasRechazadas;

    /// <summary>Conexiones abiertas ahora y rechazos desde que arrancó el servidor (para <c>/ops/metricas</c>).</summary>
    public (int Conexiones, long ConexionesRechazadas, long LlamadasRechazadas) Contadores()
    {
        lock (_candado)
        {
            return (_conexiones.Count, Interlocked.Read(ref _conexionesRechazadas), Interlocked.Read(ref _llamadasRechazadas));
        }
    }

    public async Task OnConnectedAsync(HubLifetimeContext context, Func<HubLifetimeContext, Task> next)
    {
        var id = context.Context.ConnectionId;
        var ip = context.Context.GetHttpContext()?.Connection.RemoteIpAddress?.ToString() ?? "desconocida";
        if (!Admitir(id, ip))
        {
            Interlocked.Increment(ref _conexionesRechazadas);
            LogRechazada(logger, ip);
            throw new HubException("Limitado: hay demasiadas conexiones abiertas");
        }

        try
        {
            await next(context);
        }
        catch
        {
            Soltar(id);
            throw;
        }
    }

    public async Task OnDisconnectedAsync(HubLifetimeContext context, Exception? exception, Func<HubLifetimeContext, Exception?, Task> next)
    {
        Soltar(context.Context.ConnectionId);
        await next(context, exception);
    }

    public ValueTask<object?> InvokeMethodAsync(HubInvocationContext invocationContext, Func<HubInvocationContext, ValueTask<object?>> next)
    {
        if (!Contar(invocationContext.Context.ConnectionId))
        {
            Interlocked.Increment(ref _llamadasRechazadas);
            throw new HubException("Limitado: vas muy rápido, espera unos segundos");
        }

        return next(invocationContext);
    }

    private bool Admitir(string id, string ip)
    {
        var total = opciones.Value.MaxConexiones;
        var porIp = opciones.Value.MaxConexionesPorIp;
        lock (_candado)
        {
            var deEstaIp = _porIp.GetValueOrDefault(ip);
            if ((total > 0 && _conexiones.Count >= total) || (porIp > 0 && deEstaIp >= porIp))
            {
                return false;
            }

            _conexiones[id] = new Conexion(ip);
            _porIp[ip] = deEstaIp + 1;
            return true;
        }
    }

    private void Soltar(string id)
    {
        lock (_candado)
        {
            if (!_conexiones.Remove(id, out var conexion))
            {
                return;
            }

            if (--_porIp[conexion.Ip] <= 0)
            {
                _porIp.Remove(conexion.Ip);
            }
        }
    }

    /// <summary>Ventana fija: hasta <c>Juego:LlamadasPorConexion</c> llamadas cada 10 segundos.</summary>
    private bool Contar(string id)
    {
        var maximo = opciones.Value.LlamadasPorConexion;
        var ahora = tiempo.GetUtcNow();
        lock (_candado)
        {
            if (maximo <= 0 || !_conexiones.TryGetValue(id, out var conexion))
            {
                return true;
            }

            if (ahora - conexion.Desde >= Ventana)
            {
                conexion.Desde = ahora;
                conexion.Llamadas = 0;
            }

            return ++conexion.Llamadas <= maximo;
        }
    }

    private sealed class Conexion(string ip)
    {
        public string Ip { get; } = ip;

        public DateTimeOffset Desde { get; set; }

        public int Llamadas { get; set; }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Conexión al hub rechazada por el límite (IP {Ip})")]
    private static partial void LogRechazada(ILogger logger, string ip);
}
