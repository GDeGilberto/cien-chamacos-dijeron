using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using CienChamacos.Application;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace CienChamacos.Api.Tests;

public sealed partial class CuentasTests : IDisposable
{
    private readonly CorreoFalso _correo = new();
    private readonly FabricaDeJuego _fabrica;

    public CuentasTests()
    {
        _fabrica = new FabricaDeJuego
        {
            UsarMotorReal = true,
            ServiciosExtra = s =>
            {
                s.RemoveAll<ICorreo>();
                s.AddSingleton<ICorreo>(_correo);
            },
        };
    }

    public void Dispose()
    {
        _fabrica.Dispose();
        _fabrica.BorrarCarpeta();
    }

    [Fact]
    public async Task Sin_proveedor_de_correo_no_se_ofrecen_cuentas_con_correo()
    {
        _correo.Activo = false;
        using var c = _fabrica.CreateDefaultClient();

        Assert.False((await c.GetFromJsonAsync<JsonElement>("/api/cuentas/proveedores")).GetProperty("correo").GetBoolean());
        using var r = await c.PostAsJsonAsync("/api/cuentas", new { nombre = "Ana", correo = "ana@correo.com", contrasena = "12345678" });
        Assert.Equal(HttpStatusCode.NotFound, r.StatusCode);
    }

    [Fact]
    public async Task Crear_cuenta_confirma_con_el_codigo_y_deja_entrar_con_la_contrasena()
    {
        using var c = _fabrica.CreateDefaultClient();

        using var registro = await c.PostAsJsonAsync("/api/cuentas", new { nombre = "Ana", correo = "Ana@Correo.com ", contrasena = "12345678" });
        Assert.Equal(HttpStatusCode.Accepted, registro.StatusCode);
        var codigo = _correo.UltimoCodigo("ana@correo.com");

        using var antes = await c.PostAsJsonAsync("/api/cuentas/entrar", new { correo = "ana@correo.com", contrasena = "12345678" });
        Assert.Equal(HttpStatusCode.Unauthorized, antes.StatusCode);

        using var mal = await c.PostAsJsonAsync("/api/cuentas/confirmar", new { correo = "ana@correo.com", codigo = codigo == "000000" ? "111111" : "000000" });
        Assert.Equal(HttpStatusCode.Unauthorized, mal.StatusCode);
        using var bien = await c.PostAsJsonAsync("/api/cuentas/confirmar", new { correo = "ana@correo.com", codigo });
        Assert.Equal(HttpStatusCode.NoContent, bien.StatusCode);
        var cookie = bien.Headers.GetValues("Set-Cookie").Single().Split(';')[0];

        using var yo = await Get(c, "/api/cuentas/yo", cookie);
        Assert.Equal("Ana", (await yo.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("nombre").GetString());
        using var otraVez = await c.PostAsJsonAsync("/api/cuentas/confirmar", new { correo = "ana@correo.com", codigo });
        Assert.Equal(HttpStatusCode.Unauthorized, otraVez.StatusCode);

        using var entra = await c.PostAsJsonAsync("/api/cuentas/entrar", new { correo = "ana@correo.com", contrasena = "12345678" });
        Assert.Equal(HttpStatusCode.NoContent, entra.StatusCode);
        using var equivocada = await c.PostAsJsonAsync("/api/cuentas/entrar", new { correo = "ana@correo.com", contrasena = "otra-clave" });
        Assert.Equal(HttpStatusCode.Unauthorized, equivocada.StatusCode);
    }

    [Fact]
    public async Task Tras_5_codigos_mal_escritos_el_codigo_deja_de_servir()
    {
        using var c = _fabrica.CreateDefaultClient();
        (await c.PostAsJsonAsync("/api/cuentas", new { nombre = "Ana", correo = "ana@correo.com", contrasena = "12345678" })).Dispose();
        var codigo = _correo.UltimoCodigo("ana@correo.com");
        var malo = codigo == "000000" ? "111111" : "000000";

        for (var i = 0; i < 5; i++)
        {
            using var r = await c.PostAsJsonAsync("/api/cuentas/confirmar", new { correo = "ana@correo.com", codigo = malo });
            Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode);
        }

        using var bueno = await c.PostAsJsonAsync("/api/cuentas/confirmar", new { correo = "ana@correo.com", codigo });
        Assert.Equal(HttpStatusCode.Unauthorized, bueno.StatusCode);
    }

    [Fact]
    public async Task Registrar_un_correo_que_ya_tiene_cuenta_responde_igual_y_no_manda_nada()
    {
        using var c = _fabrica.CreateDefaultClient();
        await CrearConfirmadaAsync(c, "ana@correo.com");
        var antes = _correo.Enviados.Count;

        using var r = await c.PostAsJsonAsync("/api/cuentas", new { nombre = "Otra", correo = "ana@correo.com", contrasena = "87654321" });

        Assert.Equal(HttpStatusCode.Accepted, r.StatusCode);
        Assert.Equal(antes, _correo.Enviados.Count);
        using var entra = await c.PostAsJsonAsync("/api/cuentas/entrar", new { correo = "ana@correo.com", contrasena = "12345678" });
        Assert.Equal(HttpStatusCode.NoContent, entra.StatusCode);
    }

    [Fact]
    public async Task Contrasena_corta_o_correo_invalido_se_rechazan()
    {
        using var c = _fabrica.CreateDefaultClient();

        using var corta = await c.PostAsJsonAsync("/api/cuentas", new { nombre = "Ana", correo = "ana@correo.com", contrasena = "1234567" });
        using var raro = await c.PostAsJsonAsync("/api/cuentas", new { nombre = "Ana", correo = "no-es-correo", contrasena = "12345678" });

        Assert.Equal(HttpStatusCode.BadRequest, corta.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, raro.StatusCode);
    }

    [Fact]
    public async Task Tras_5_fallos_la_cuenta_se_bloquea_aunque_la_contrasena_sea_buena()
    {
        using var c = _fabrica.CreateDefaultClient();
        await CrearConfirmadaAsync(c, "ana@correo.com");
        for (var i = 0; i < 5; i++)
        {
            using var r = await _fabrica.CreateDefaultClient().PostAsJsonAsync("/api/cuentas/entrar", new { correo = "ana@correo.com", contrasena = "mala-" + i });
            Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode);
        }

        using var buena = await _fabrica.CreateDefaultClient().PostAsJsonAsync("/api/cuentas/entrar", new { correo = "ana@correo.com", contrasena = "12345678" });
        Assert.True(buena.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.TooManyRequests);
    }

    [Fact]
    public async Task Recuperar_la_contrasena_cambia_la_clave_y_cierra_las_sesiones_abiertas()
    {
        using var c = _fabrica.CreateDefaultClient();
        var cookie = await CrearConfirmadaAsync(c, "ana@correo.com");

        using var olvide = await c.PostAsJsonAsync("/api/cuentas/olvide", new { correo = "ana@correo.com" });
        Assert.Equal(HttpStatusCode.Accepted, olvide.StatusCode);
        var codigo = _correo.UltimoCodigo("ana@correo.com");
        using var restablece = await c.PostAsJsonAsync("/api/cuentas/restablecer", new { correo = "ana@correo.com", codigo, contrasena = "nueva-clave-1" });
        Assert.Equal(HttpStatusCode.NoContent, restablece.StatusCode);

        using var vieja = await c.PostAsJsonAsync("/api/cuentas/entrar", new { correo = "ana@correo.com", contrasena = "12345678" });
        Assert.Equal(HttpStatusCode.Unauthorized, vieja.StatusCode);
        using var nueva = await c.PostAsJsonAsync("/api/cuentas/entrar", new { correo = "ana@correo.com", contrasena = "nueva-clave-1" });
        Assert.Equal(HttpStatusCode.NoContent, nueva.StatusCode);
        using var sesionVieja = await Get(c, "/api/cuentas/yo", cookie);
        Assert.Equal(HttpStatusCode.Unauthorized, sesionVieja.StatusCode);
    }

    [Fact]
    public async Task Olvide_de_un_correo_sin_cuenta_responde_igual_y_no_manda_nada()
    {
        using var c = _fabrica.CreateDefaultClient();

        using var r = await c.PostAsJsonAsync("/api/cuentas/olvide", new { correo = "nadie@correo.com" });

        Assert.Equal(HttpStatusCode.Accepted, r.StatusCode);
        Assert.Empty(_correo.Enviados);
    }

    private async Task<string> CrearConfirmadaAsync(HttpClient c, string correo)
    {
        (await c.PostAsJsonAsync("/api/cuentas", new { nombre = "Ana", correo, contrasena = "12345678" })).Dispose();
        using var r = await c.PostAsJsonAsync("/api/cuentas/confirmar", new { correo, codigo = _correo.UltimoCodigo(correo) });
        r.EnsureSuccessStatusCode();
        return r.Headers.GetValues("Set-Cookie").Single().Split(';')[0];
    }

    private static async Task<HttpResponseMessage> Get(HttpClient c, string url, string cookie)
    {
        using var m = new HttpRequestMessage(HttpMethod.Get, url);
        m.Headers.Add("Cookie", cookie);
        return await c.SendAsync(m);
    }

    private sealed partial class CorreoFalso : ICorreo
    {
        public bool Activo { get; set; } = true;

        public bool Disponible => Activo;

        public List<(string Para, string Texto)> Enviados { get; } = [];

        public Task EnviarAsync(string para, string asunto, string texto, CancellationToken ct)
        {
            Enviados.Add((para, texto));
            return Task.CompletedTask;
        }

        public string UltimoCodigo(string para) =>
            Codigo().Match(Enviados.Last(e => e.Para == para).Texto).Groups[1].Value;

        [GeneratedRegex(@"(\d{6})")]
        private static partial Regex Codigo();
    }
}
