using System.Globalization;

namespace CienChamacos.Api.Operacion;

/// <summary>
/// Subcomando <c>--healthcheck</c> (M11): la imagen chiseled no trae curl, así que el <c>HEALTHCHECK</c> de Docker
/// llama a la propia app. Hace GET a <c>/salud</c> por loopback y termina con 0 (200) o 1 (cualquier otra cosa).
/// </summary>
internal static class ChequeoDeSalud
{
    public const string Bandera = "--healthcheck";
    public const int PuertoPorDefecto = 8080;

    public static bool Pedido(string[] args) => args.Contains(Bandera, StringComparer.Ordinal);

    public static async Task<int> EjecutarAsync(Func<string, string?> entorno, HttpMessageHandler? manejador = null, TimeSpan? limite = null)
    {
        using var cliente = manejador is null ? new HttpClient() : new HttpClient(manejador);
        cliente.Timeout = limite ?? TimeSpan.FromSeconds(4);
        try
        {
            using var respuesta = await cliente.GetAsync(new Uri($"http://127.0.0.1:{Puerto(entorno)}/salud"));
            return respuesta.IsSuccessStatusCode ? 0 : 1;
        }
        catch (HttpRequestException)
        {
            return 1;
        }
        catch (TaskCanceledException)
        {
            return 1;
        }
    }

    /// <summary>Primer puerto de <c>ASPNETCORE_HTTP_PORTS</c> o de <c>ASPNETCORE_URLS</c>; si no hay, 8080 (el de la imagen).</summary>
    public static int Puerto(Func<string, string?> entorno)
    {
        var puertos = entorno("ASPNETCORE_HTTP_PORTS")?.Split([';', ','], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        if (puertos is { Length: > 0 } && int.TryParse(puertos[0], NumberStyles.None, CultureInfo.InvariantCulture, out var puerto))
        {
            return puerto;
        }

        var urls = entorno("ASPNETCORE_URLS")?.Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        if (urls is { Length: > 0 } && Uri.TryCreate(urls[0].Replace("*", "localhost", StringComparison.Ordinal).Replace("+", "localhost", StringComparison.Ordinal), UriKind.Absolute, out var uri) && uri.Port > 0)
        {
            return uri.Port;
        }

        return PuertoPorDefecto;
    }
}
