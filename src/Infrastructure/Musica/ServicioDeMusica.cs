using System.Collections.Concurrent;
using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace CienChamacos.Infrastructure.Musica;

public enum EstadoDeMusica
{
    Ok,
    Desconocida,

    /// <summary>Ya se está descargando (o eliminando) esa pista: la segunda petición no espera, responde de inmediato (409).</summary>
    EnCurso,

    /// <summary>Falló la fuente: no responde, el archivo no es el esperado o no se pudo guardar.</summary>
    FalloDeFuente,

    /// <summary>La pista por defecto viaja en el repo: no se descarga ni se elimina.</summary>
    EsPorDefecto,
}

public sealed record PistaConEstado(PistaDeCatalogo Pista, bool Descargada);

public sealed record ResultadoDeMusica(EstadoDeMusica Estado, PistaConEstado? Pista, string? Motivo);

/// <summary>
/// Música bajo demanda (D-49). Lista el catálogo con su estado y baja a <see cref="OpcionesDelJuego.CarpetaMusica"/> la pista que
/// pide el staff, SOLO desde la <c>url</c> del catálogo (nunca una que venga del cliente). Defensas, ver docs/08-seguridad.md:
/// https y host de una lista fija en cada salto, redirecciones manuales (máx. <see cref="MaximoDeRedirecciones"/>), IP resuelta pública
/// (<see cref="ConexionSegura"/>), tope de bytes, plazo total, sha256 contra el catálogo y escritura atómica (<c>.part</c> + mover).
/// </summary>
public sealed partial class ServicioDeMusica(
    IOptions<OpcionesDelJuego> opciones,
    IHttpClientFactory fabricaHttp,
    CatalogoDeMusica catalogo,
    ILogger<ServicioDeMusica> logger)
{
    public const string NombreCliente = "musica";
    public const int MaximoDeRedirecciones = 3;
    public const string SufijoTemporal = ".part";

    /// <summary>Plazo total de una descarga.</summary>
    public TimeSpan Plazo { get; init; } = TimeSpan.FromMinutes(3);

    private readonly ConcurrentDictionary<string, SemaphoreSlim> _cerrojos = new(StringComparer.Ordinal);

    private string Carpeta => opciones.Value.CarpetaMusica;

    public IReadOnlyList<PistaConEstado> Listar() => [.. catalogo.Pistas.Select(Estado)];

    public PistaConEstado? Obtener(string? id) => catalogo.Buscar(id) is { } p ? Estado(p) : null;

    /// <summary>Ruta del archivo descargado, o null si no es una pista del catálogo, es la de por defecto (la sirve el sitio estático)
    /// o aún no se descarga. La ruta se arma con la carpeta y datos del catálogo, nunca con texto del cliente.</summary>
    public string? RutaDeArchivo(string? id)
    {
        var pista = catalogo.Buscar(id);
        if (pista is null || pista.PorDefecto)
        {
            return null;
        }

        var ruta = RutaDe(pista);
        return File.Exists(ruta) ? ruta : null;
    }

    /// <summary>Borra los <c>.part</c> que dejó una descarga interrumpida. Se llama al arrancar.</summary>
    public void LimpiarTemporales()
    {
        if (!Directory.Exists(Carpeta))
        {
            return;
        }

        foreach (var archivo in Directory.EnumerateFiles(Carpeta, "*" + SufijoTemporal))
        {
            try
            {
                File.Delete(archivo);
            }
            catch (IOException)
            {
                // Otro proceso lo tiene abierto: se intenta de nuevo en el siguiente arranque.
            }
        }
    }

    public async Task<ResultadoDeMusica> DescargarAsync(string? id, CancellationToken ct)
    {
        var pista = catalogo.Buscar(id);
        if (pista is null)
        {
            return new ResultadoDeMusica(EstadoDeMusica.Desconocida, null, "Esa canción no existe en el catálogo");
        }

        if (pista.PorDefecto || File.Exists(RutaDe(pista)))
        {
            return new ResultadoDeMusica(EstadoDeMusica.Ok, Estado(pista), null);
        }

        var cerrojo = _cerrojos.GetOrAdd(pista.Id, _ => new SemaphoreSlim(1, 1));
        if (!await cerrojo.WaitAsync(0, ct))
        {
            return new ResultadoDeMusica(EstadoDeMusica.EnCurso, null, "Esa canción ya se está descargando");
        }

        try
        {
            if (File.Exists(RutaDe(pista)))
            {
                return new ResultadoDeMusica(EstadoDeMusica.Ok, Estado(pista), null);
            }

            var error = await BajarAsync(pista, ct);
            if (error is not null)
            {
                LogFallo(logger, pista.Id, error);
                return new ResultadoDeMusica(EstadoDeMusica.FalloDeFuente, null, error);
            }

            LogDescargada(logger, pista.Id);
            return new ResultadoDeMusica(EstadoDeMusica.Ok, Estado(pista), null);
        }
        finally
        {
            cerrojo.Release();
        }
    }

    public async Task<ResultadoDeMusica> EliminarAsync(string? id, CancellationToken ct)
    {
        var pista = catalogo.Buscar(id);
        if (pista is null)
        {
            return new ResultadoDeMusica(EstadoDeMusica.Desconocida, null, "Esa canción no existe en el catálogo");
        }

        if (pista.PorDefecto)
        {
            return new ResultadoDeMusica(EstadoDeMusica.EsPorDefecto, null, "La canción por defecto viene con el juego y no se puede eliminar");
        }

        var cerrojo = _cerrojos.GetOrAdd(pista.Id, _ => new SemaphoreSlim(1, 1));
        if (!await cerrojo.WaitAsync(0, ct))
        {
            return new ResultadoDeMusica(EstadoDeMusica.EnCurso, null, "Esa canción se está descargando");
        }

        try
        {
            File.Delete(RutaDe(pista)); // idempotente: no falla si no estaba
            return new ResultadoDeMusica(EstadoDeMusica.Ok, Estado(pista), null);
        }
        finally
        {
            cerrojo.Release();
        }
    }

    private PistaConEstado Estado(PistaDeCatalogo pista) => new(pista, pista.PorDefecto || File.Exists(RutaDe(pista)));

    private string RutaDe(PistaDeCatalogo pista) => Path.Combine(Carpeta, pista.Id + pista.Extension);

    /// <summary>Devuelve null si todo salió bien o el motivo (en español, apto para mostrar) si falló.</summary>
    private async Task<string?> BajarAsync(PistaDeCatalogo pista, CancellationToken ct)
    {
        Directory.CreateDirectory(Carpeta);
        var destino = RutaDe(pista);
        var temporal = destino + SufijoTemporal;
        using var limite = CancellationTokenSource.CreateLinkedTokenSource(ct);
        limite.CancelAfter(Plazo);
        try
        {
            using var cliente = fabricaHttp.CreateClient(NombreCliente);
            using var respuesta = await PedirAsync(cliente, new Uri(pista.Url), limite.Token);
            if (respuesta.Error is not null)
            {
                return respuesta.Error;
            }

            var tope = pista.Bytes + (pista.Bytes / 100);
            if (respuesta.Respuesta!.Content.Headers.ContentLength > tope)
            {
                return "El archivo de la fuente es más grande de lo esperado";
            }

            var hash = await EscribirAsync(respuesta.Respuesta, temporal, tope, limite.Token);
            if (hash is null)
            {
                return "El archivo de la fuente es más grande de lo esperado";
            }

            if (!string.Equals(hash, pista.Sha256, StringComparison.OrdinalIgnoreCase))
            {
                return "El archivo de la fuente cambió: no coincide con el que registramos";
            }

            File.Move(temporal, destino, overwrite: true);
            return null;
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            return "La fuente tardó demasiado en responder";
        }
        catch (HttpRequestException e)
        {
            return "No se pudo conectar con la fuente: " + e.Message;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return "No se pudo guardar el archivo en el servidor";
        }
        finally
        {
            BorrarSiExiste(temporal);
        }
    }

    private sealed record Pedido(HttpResponseMessage? Respuesta, string? Error) : IDisposable
    {
        public void Dispose() => Respuesta?.Dispose();
    }

    /// <summary>GET sin seguir redirecciones solas: cada salto se revalida (https y host permitido).</summary>
    private static async Task<Pedido> PedirAsync(HttpClient cliente, Uri url, CancellationToken ct)
    {
        for (var saltos = 0; ; saltos++)
        {
            if (!CatalogoDeMusica.EsUrlPermitida(url))
            {
                return new Pedido(null, "La fuente redirige a una dirección no permitida");
            }

            using var peticion = new HttpRequestMessage(HttpMethod.Get, url);
            var respuesta = await cliente.SendAsync(peticion, HttpCompletionOption.ResponseHeadersRead, ct);
            if (respuesta.StatusCode is HttpStatusCode.Moved or HttpStatusCode.Redirect or HttpStatusCode.RedirectMethod
                or HttpStatusCode.TemporaryRedirect or HttpStatusCode.PermanentRedirect)
            {
                var destino = respuesta.Headers.Location;
                respuesta.Dispose();
                if (destino is null || saltos >= MaximoDeRedirecciones)
                {
                    return new Pedido(null, "La fuente redirige demasiadas veces");
                }

                url = destino.IsAbsoluteUri ? destino : new Uri(url, destino);
                continue;
            }

            if (!respuesta.IsSuccessStatusCode)
            {
                var codigo = (int)respuesta.StatusCode;
                respuesta.Dispose();
                return new Pedido(null, $"La fuente respondió {codigo}");
            }

            return new Pedido(respuesta, null);
        }
    }

    /// <summary>Copia el cuerpo a <paramref name="temporal"/> calculando el sha256; corta si pasa de <paramref name="tope"/> (devuelve null).</summary>
    private static async Task<string?> EscribirAsync(HttpResponseMessage respuesta, string temporal, long tope, CancellationToken ct)
    {
        using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        await using var origen = await respuesta.Content.ReadAsStreamAsync(ct);
        await using var salida = new FileStream(temporal, FileMode.Create, FileAccess.Write, FileShare.None, 81920, useAsync: true);
        var buffer = new byte[81920];
        long total = 0;
        int leidos;
        while ((leidos = await origen.ReadAsync(buffer, ct)) > 0)
        {
            total += leidos;
            if (total > tope)
            {
                return null;
            }

            hash.AppendData(buffer, 0, leidos);
            await salida.WriteAsync(buffer.AsMemory(0, leidos), ct);
        }

        await salida.FlushAsync(ct);
        return Convert.ToHexStringLower(hash.GetHashAndReset());
    }

    private static void BorrarSiExiste(string ruta)
    {
        try
        {
            File.Delete(ruta);
        }
        catch (IOException)
        {
            // Se limpia al arrancar (LimpiarTemporales).
        }
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Música descargada: {Id}")]
    private static partial void LogDescargada(ILogger logger, string id);

    [LoggerMessage(Level = LogLevel.Warning, Message = "No se pudo descargar la música {Id}: {Motivo}")]
    private static partial void LogFallo(ILogger logger, string id, string motivo);
}

/// <summary>
/// Conexión de salida de la descarga: resuelve el nombre y se niega a conectar a una IP que no sea pública (loopback, red privada,
/// link-local, CGNAT, multicast), para que un DNS manipulado no apunte al servidor a la red interna (SSRF).
/// </summary>
public static class ConexionSegura
{
    public static bool EsPublica(IPAddress ip)
    {
        ArgumentNullException.ThrowIfNull(ip);
        if (ip.IsIPv4MappedToIPv6)
        {
            ip = ip.MapToIPv4();
        }

        if (IPAddress.IsLoopback(ip) || ip.Equals(IPAddress.Any) || ip.Equals(IPAddress.IPv6Any) || ip.IsIPv6LinkLocal
            || ip.IsIPv6SiteLocal || ip.IsIPv6Multicast || ip.IsIPv6UniqueLocal)
        {
            return false;
        }

        if (ip.AddressFamily != AddressFamily.InterNetwork)
        {
            return true;
        }

        var b = ip.GetAddressBytes();
        return !(b[0] == 0 || b[0] == 10 || b[0] >= 224
            || (b[0] == 100 && b[1] is >= 64 and <= 127)
            || (b[0] == 169 && b[1] == 254)
            || (b[0] == 172 && b[1] is >= 16 and <= 31)
            || (b[0] == 192 && b[1] == 168)
            || (b[0] == 192 && b[1] == 0 && b[2] == 0));
    }

    /// <summary>Para <c>SocketsHttpHandler.ConnectCallback</c>.</summary>
    public static async ValueTask<Stream> ConectarAsync(SocketsHttpConnectionContext contexto, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(contexto);
        var direcciones = await Dns.GetHostAddressesAsync(contexto.DnsEndPoint.Host, ct);
        var permitidas = direcciones.Where(EsPublica).ToList();
        if (permitidas.Count == 0)
        {
            throw new HttpRequestException("La dirección de la fuente no es pública");
        }

        var socket = new Socket(SocketType.Stream, ProtocolType.Tcp) { NoDelay = true };
        try
        {
            await socket.ConnectAsync([.. permitidas], contexto.DnsEndPoint.Port, ct);
            return new NetworkStream(socket, ownsSocket: true);
        }
        catch
        {
            socket.Dispose();
            throw;
        }
    }
}
