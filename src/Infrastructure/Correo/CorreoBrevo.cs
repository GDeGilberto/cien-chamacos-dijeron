using System.Net.Http.Json;
using CienChamacos.Application;
using Microsoft.Extensions.Options;

namespace CienChamacos.Infrastructure.Correo;

/// <summary>Correo transaccional por la API de Brevo (plan gratuito). Sin llave no está disponible.</summary>
internal sealed class CorreoBrevo(IHttpClientFactory clientes, IOptions<OpcionesDelJuego> opciones) : ICorreo
{
    public const string NombreCliente = "brevo";

    public bool Disponible => !string.IsNullOrWhiteSpace(opciones.Value.BrevoApiKey) && !string.IsNullOrWhiteSpace(opciones.Value.CorreoRemitente);

    public Task EnviarAsync(string para, string asunto, string texto, CancellationToken ct) =>
        EnviarAsync(para, asunto, texto, null, ct);

    public async Task EnviarAsync(string para, string asunto, string texto, string? html, CancellationToken ct)
    {
        if (!Disponible)
        {
            throw new InvalidOperationException("No hay proveedor de correo configurado.");
        }

        var o = opciones.Value;
        var cuerpo = new Dictionary<string, object>
        {
            ["sender"] = new { name = o.CorreoRemitenteNombre, email = o.CorreoRemitente },
            ["to"] = new[] { new { email = para } },
            ["subject"] = asunto,
            ["textContent"] = texto,
        };
        if (!string.IsNullOrWhiteSpace(html))
        {
            cuerpo["htmlContent"] = html;
        }

        using var cliente = clientes.CreateClient(NombreCliente);
        using var peticion = new HttpRequestMessage(HttpMethod.Post, o.BrevoUrl)
        {
            Content = JsonContent.Create(cuerpo),
        };
        peticion.Headers.Add("api-key", o.BrevoApiKey);
        using var respuesta = await cliente.SendAsync(peticion, ct);
        respuesta.EnsureSuccessStatusCode();
    }
}
