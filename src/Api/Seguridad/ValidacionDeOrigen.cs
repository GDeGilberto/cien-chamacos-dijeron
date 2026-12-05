using CienChamacos.Infrastructure;
using Microsoft.Extensions.Options;

namespace CienChamacos.Api.Seguridad;

/// <summary>
/// A5 (CSRF / CSWSH): si un navegador manda <c>Origin</c> al hub o a un POST/DELETE de <c>/api</c> u <c>/ops</c>,
/// debe ser el mismo host o estar en <c>Juego:OrigenesPermitidos</c>; si no, 403.
/// Sin <c>Origin</c> (clientes que no son navegador) se deja pasar: la cookie SameSite=Strict cubre el resto.
/// </summary>
internal sealed class ValidacionDeOrigen(RequestDelegate siguiente, IOptions<OpcionesDelJuego> opciones)
{
    public async Task InvokeAsync(HttpContext http)
    {
        if (Aplica(http.Request) && http.Request.Headers.Origin.ToString() is { Length: > 0 } origen && !Permitido(origen, http.Request))
        {
            http.Response.StatusCode = StatusCodes.Status403Forbidden;
            return;
        }

        await siguiente(http);
    }

    private static bool Aplica(HttpRequest request)
    {
        if (request.Path.StartsWithSegments("/hub", StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }

        var escribe = !(HttpMethods.IsGet(request.Method) || HttpMethods.IsHead(request.Method) || HttpMethods.IsOptions(request.Method));
        return escribe && (request.Path.StartsWithSegments("/api", StringComparison.OrdinalIgnoreCase)
            || request.Path.StartsWithSegments("/ops", StringComparison.OrdinalIgnoreCase));
    }

    private bool Permitido(string origen, HttpRequest request)
    {
        if (opciones.Value.OrigenesPermitidos.Any(o => string.Equals(o.TrimEnd('/'), origen, StringComparison.OrdinalIgnoreCase)))
        {
            return true;
        }

        return Uri.TryCreate(origen, UriKind.Absolute, out var uri)
            && string.Equals(uri.Authority, request.Host.Value, StringComparison.OrdinalIgnoreCase);
    }
}
