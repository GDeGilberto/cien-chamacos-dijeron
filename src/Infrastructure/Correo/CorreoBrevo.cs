using System.Net.Http.Json;
using CienChamacos.Application;
using Microsoft.Extensions.Options;

namespace CienChamacos.Infrastructure.Correo;

/// <summary>Correo transaccional por la API de Brevo (plan gratuito). Sin llave no está disponible.</summary>
internal sealed class CorreoBrevo(IHttpClientFactory clientes, IOptions<OpcionesDelJuego> opciones) : ICorreo
{
    public const string NombreCliente = "brevo";

    public bool Disponible => !string.IsNullOrWhiteSpace(opciones.Value.BrevoApiKey) && !string.IsNullOrWhiteSpace(opciones.Value.CorreoRemitente);

    public async Task EnviarAsync(string para, string asunto, string texto, CancellationToken ct)
    {
        if (!Disponible)
        {
            throw new InvalidOperationException("No hay proveedor de correo configurado.");
        }

        var o = opciones.Value;
        using var cliente = clientes.CreateClient(NombreCliente);
        using var peticion = new HttpRequestMessage(HttpMethod.Post, "https://api.brevo.com/v3/smtp/email")
        {
            Content = JsonContent.Create(new
            {
                sender = new { name = o.CorreoRemitenteNombre, email = o.CorreoRemitente },
                to = new[] { new { email = para } },
                subject = asunto,
                textContent = texto,
            }),
        };
        peticion.Headers.Add("api-key", o.BrevoApiKey);
        using var respuesta = await cliente.SendAsync(peticion, ct);
        respuesta.EnsureSuccessStatusCode();
    }
}
