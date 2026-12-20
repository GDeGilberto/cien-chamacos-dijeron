using System.Net;
using System.Net.Http.Json;
using CienChamacos.Api.Cuentas;
using CienChamacos.Application;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace CienChamacos.Api.Tests;

/// <summary>Tope global de correos de cuenta por hora (<c>Juego:CorreosMaxPorHora</c>): quien registre direcciones distintas sin parar
/// no puede gastar la cuota del proveedor de correo. Además de los límites por IP y por dirección que ya existían.</summary>
public sealed class LimitesDeRegistroTests : IDisposable
{
    private readonly FabricaDeJuego _fabrica = new()
    {
        UsarMotorReal = true,
        Ajustes = { ["Juego:CorreosMaxPorHora"] = "3" },
        ServiciosExtra = s =>
        {
            s.RemoveAll<ICorreo>();
            s.AddSingleton<ICorreo, CorreoQueNoHaceNada>();
        },
    };

    public void Dispose()
    {
        _fabrica.Dispose();
        _fabrica.BorrarCarpeta();
    }

    private static Task<HttpResponseMessage> RegistrarAsync(HttpClient c, string correo) =>
        c.PostAsJsonAsync("/api/cuentas", new { terminos = ServicioDeCuentas.VersionDeTerminos, nombre = "Ana", correo, contrasena = "Clave12345" });

    [Fact]
    public async Task Pasado_el_tope_global_de_correos_se_responde_429_aunque_las_direcciones_sean_distintas()
    {
        using var cliente = _fabrica.CreateDefaultClient();
        for (var i = 0; i < 3; i++)
        {
            using var ok = await RegistrarAsync(cliente, $"persona{i}@correo.com");
            Assert.Equal(HttpStatusCode.Accepted, ok.StatusCode);
        }

        using var rechazado = await RegistrarAsync(cliente, "otra@correo.com");

        Assert.Equal(HttpStatusCode.TooManyRequests, rechazado.StatusCode);
        Assert.True(rechazado.Headers.RetryAfter is not null);
    }

    [Fact]
    public async Task El_tope_tambien_cuenta_reenvios_y_olvide_mi_contrasena()
    {
        using var cliente = _fabrica.CreateDefaultClient();
        using var a = await RegistrarAsync(cliente, "ana@correo.com");
        using var b = await cliente.PostAsJsonAsync("/api/cuentas/olvide", new { correo = "beto@correo.com" });
        using var c = await cliente.PostAsJsonAsync("/api/cuentas/reenviar", new { correo = "carla@correo.com" });

        using var d = await cliente.PostAsJsonAsync("/api/cuentas/olvide", new { correo = "diana@correo.com" });

        Assert.Equal(HttpStatusCode.TooManyRequests, d.StatusCode);
    }

    private sealed class CorreoQueNoHaceNada : ICorreo
    {
        public bool Disponible => true;

        public Task EnviarAsync(string para, string asunto, string texto, CancellationToken ct) => Task.CompletedTask;
    }
}
