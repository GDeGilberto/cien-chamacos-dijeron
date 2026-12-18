using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using CienChamacos.Api.Cuentas;
using CienChamacos.Application;
using CienChamacos.Infrastructure.Persistencia;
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
        using var r = await c.PostAsJsonAsync("/api/cuentas", new { terminos = ServicioDeCuentas.VersionDeTerminos, nombre = "Ana", correo = "ana@correo.com", contrasena = "Clave12345" });
        Assert.Equal(HttpStatusCode.NotFound, r.StatusCode);
    }

    [Fact]
    public async Task Crear_cuenta_confirma_con_el_codigo_y_deja_entrar_con_la_contrasena()
    {
        using var c = _fabrica.CreateDefaultClient();

        using var registro = await c.PostAsJsonAsync("/api/cuentas", new { terminos = ServicioDeCuentas.VersionDeTerminos, nombre = "Ana", correo = "Ana@Correo.com ", contrasena = "Clave12345" });
        Assert.Equal(HttpStatusCode.Accepted, registro.StatusCode);
        var codigo = _correo.UltimoCodigo("ana@correo.com");

        using var antes = await c.PostAsJsonAsync("/api/cuentas/entrar", new { correo = "ana@correo.com", contrasena = "Clave12345" });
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

        using var entra = await c.PostAsJsonAsync("/api/cuentas/entrar", new { correo = "ana@correo.com", contrasena = "Clave12345" });
        Assert.Equal(HttpStatusCode.NoContent, entra.StatusCode);
        using var equivocada = await c.PostAsJsonAsync("/api/cuentas/entrar", new { correo = "ana@correo.com", contrasena = "otra-clave" });
        Assert.Equal(HttpStatusCode.Unauthorized, equivocada.StatusCode);
    }

    [Fact]
    public async Task Tras_5_codigos_mal_escritos_el_codigo_deja_de_servir()
    {
        using var c = _fabrica.CreateDefaultClient();
        (await c.PostAsJsonAsync("/api/cuentas", new { terminos = ServicioDeCuentas.VersionDeTerminos, nombre = "Ana", correo = "ana@correo.com", contrasena = "Clave12345" })).Dispose();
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

        using var r = await c.PostAsJsonAsync("/api/cuentas", new { terminos = ServicioDeCuentas.VersionDeTerminos, nombre = "Otra", correo = "ana@correo.com", contrasena = "87654321" });

        Assert.Equal(HttpStatusCode.Accepted, r.StatusCode);
        Assert.Equal(antes, _correo.Enviados.Count);
        using var entra = await c.PostAsJsonAsync("/api/cuentas/entrar", new { correo = "ana@correo.com", contrasena = "Clave12345" });
        Assert.Equal(HttpStatusCode.NoContent, entra.StatusCode);
    }

    [Theory]
    [InlineData("Abcdefg1", HttpStatusCode.Accepted)]
    [InlineData("abcdefg1", HttpStatusCode.BadRequest)]
    [InlineData("Abcdefgh", HttpStatusCode.BadRequest)]
    [InlineData("Abc1", HttpStatusCode.BadRequest)]
    public async Task La_contrasena_pide_8_caracteres_una_mayuscula_y_un_numero(string contrasena, HttpStatusCode esperado)
    {
        using var c = _fabrica.CreateDefaultClient();
        using var r = await c.PostAsJsonAsync("/api/cuentas", new { terminos = ServicioDeCuentas.VersionDeTerminos, nombre = "Ana", correo = "ana@correo.com", contrasena });
        Assert.Equal(esperado, r.StatusCode);
    }

    [Fact]
    public async Task Al_recuperar_la_contrasena_nueva_tambien_debe_cumplir_la_regla()
    {
        using var c = _fabrica.CreateDefaultClient();
        (await CrearConfirmadaAsync(c, "ana@correo.com")).ToString();
        (await c.PostAsJsonAsync("/api/cuentas/olvide", new { correo = "ana@correo.com" })).Dispose();
        var codigo = _correo.UltimoCodigo("ana@correo.com");

        using var floja = await c.PostAsJsonAsync("/api/cuentas/restablecer", new { correo = "ana@correo.com", codigo, contrasena = "solominusculas" });
        Assert.Equal(HttpStatusCode.Unauthorized, floja.StatusCode);

        // La contraseña de antes sigue sirviendo, y el código no se gastó: con una buena se puede cambiar.
        using var buena = await c.PostAsJsonAsync("/api/cuentas/entrar", new { correo = "ana@correo.com", contrasena = "Clave12345" });
        Assert.Equal(HttpStatusCode.NoContent, buena.StatusCode);
        using var cambia = await c.PostAsJsonAsync("/api/cuentas/restablecer", new { correo = "ana@correo.com", codigo, contrasena = "Nueva-clave-1" });
        Assert.Equal(HttpStatusCode.NoContent, cambia.StatusCode);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("2020-01-01")]
    public async Task Sin_aceptar_los_terminos_vigentes_no_se_crea_la_cuenta(string? terminos)
    {
        using var c = _fabrica.CreateDefaultClient();

        using var r = await c.PostAsJsonAsync("/api/cuentas", new { terminos, nombre = "Ana", correo = "ana@correo.com", contrasena = "Clave12345" });

        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
        Assert.Empty(_correo.Enviados);
    }

    [Fact]
    public async Task Al_crear_la_cuenta_se_guarda_la_version_de_los_terminos_aceptados()
    {
        using var c = _fabrica.CreateDefaultClient();

        (await c.PostAsJsonAsync("/api/cuentas", new { terminos = ServicioDeCuentas.VersionDeTerminos, nombre = "Ana", correo = "ana@correo.com", contrasena = "Clave12345" })).Dispose();

        using var scope = _fabrica.Services.CreateScope();
        var usuarios = scope.ServiceProvider.GetRequiredService<Microsoft.AspNetCore.Identity.UserManager<Cuenta>>();
        var cuenta = await usuarios.FindByEmailAsync("ana@correo.com");
        var claims = await usuarios.GetClaimsAsync(cuenta!);
        var terminos = Assert.Single(claims, x => x.Type == ServicioDeCuentas.ClaimDeTerminos);
        Assert.StartsWith(ServicioDeCuentas.VersionDeTerminos + "|", terminos.Value);
    }

    [Fact]
    public async Task Contrasena_corta_o_correo_invalido_se_rechazan()
    {
        using var c = _fabrica.CreateDefaultClient();

        using var corta = await c.PostAsJsonAsync("/api/cuentas", new { terminos = ServicioDeCuentas.VersionDeTerminos, nombre = "Ana", correo = "ana@correo.com", contrasena = "1234567" });
        using var raro = await c.PostAsJsonAsync("/api/cuentas", new { terminos = ServicioDeCuentas.VersionDeTerminos, nombre = "Ana", correo = "no-es-correo", contrasena = "Clave12345" });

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

        using var buena = await _fabrica.CreateDefaultClient().PostAsJsonAsync("/api/cuentas/entrar", new { correo = "ana@correo.com", contrasena = "Clave12345" });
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
        using var restablece = await c.PostAsJsonAsync("/api/cuentas/restablecer", new { correo = "ana@correo.com", codigo, contrasena = "Nueva-clave-1" });
        Assert.Equal(HttpStatusCode.NoContent, restablece.StatusCode);

        using var vieja = await c.PostAsJsonAsync("/api/cuentas/entrar", new { correo = "ana@correo.com", contrasena = "Clave12345" });
        Assert.Equal(HttpStatusCode.Unauthorized, vieja.StatusCode);
        using var nueva = await c.PostAsJsonAsync("/api/cuentas/entrar", new { correo = "ana@correo.com", contrasena = "Nueva-clave-1" });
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

    [Fact]
    public async Task La_sala_de_la_cuenta_pide_sesion_y_es_una_sola_por_cuenta()
    {
        using var c = _fabrica.CreateDefaultClient();
        using var sinSesion = await Post(c, "/api/cuentas/sala", null, null);
        Assert.Equal(HttpStatusCode.Unauthorized, sinSesion.StatusCode);

        var cookie = await CrearConfirmadaAsync(c, "ana@correo.com");
        using var primera = await Post(c, "/api/cuentas/sala", cookie, null);
        Assert.Equal(HttpStatusCode.OK, primera.StatusCode);
        var a = await primera.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(6, a.GetProperty("arbitro").GetString()!.Length);
        Assert.NotEqual(a.GetProperty("arbitro").GetString(), a.GetProperty("presentador").GetString());

        using var otraVez = await Post(c, "/api/cuentas/sala", cookie, null);
        var b = await otraVez.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(a.GetProperty("arbitro").GetString(), b.GetProperty("arbitro").GetString());
        Assert.Equal(a.GetProperty("presentador").GetString(), b.GetProperty("presentador").GetString());
    }

    [Fact]
    public async Task Dos_cuentas_tienen_cada_una_su_sala()
    {
        using var c = _fabrica.CreateDefaultClient();
        var ana = await CrearConfirmadaAsync(c, "ana@correo.com");
        var beto = await CrearConfirmadaAsync(c, "beto@correo.com");

        using var deAna = await Post(c, "/api/cuentas/sala", ana, null);
        using var deBeto = await Post(c, "/api/cuentas/sala", beto, null);
        var x = await deAna.Content.ReadFromJsonAsync<JsonElement>();
        var y = await deBeto.Content.ReadFromJsonAsync<JsonElement>();

        Assert.NotEqual(x.GetProperty("arbitro").GetString(), y.GetProperty("arbitro").GetString());
        Assert.NotEqual(x.GetProperty("presentador").GetString(), y.GetProperty("presentador").GetString());
    }

    [Fact]
    public async Task Cambiar_el_codigo_de_un_rol_deja_igual_el_otro_y_solo_toca_la_sala_propia()
    {
        using var c = _fabrica.CreateDefaultClient();
        var ana = await CrearConfirmadaAsync(c, "ana@correo.com");
        var beto = await CrearConfirmadaAsync(c, "beto@correo.com");
        using var antes = await Post(c, "/api/cuentas/sala", ana, null);
        using var deBeto = await Post(c, "/api/cuentas/sala", beto, null);
        var viejo = await antes.Content.ReadFromJsonAsync<JsonElement>();
        var delOtro = await deBeto.Content.ReadFromJsonAsync<JsonElement>();

        using var malRol = await Post(c, "/api/cuentas/sala/cambiar", ana, new { rol = "tablero" });
        Assert.Equal(HttpStatusCode.BadRequest, malRol.StatusCode);

        using var cambio = await Post(c, "/api/cuentas/sala/cambiar", ana, new { rol = "arbitro" });
        var nuevo = await cambio.Content.ReadFromJsonAsync<JsonElement>();
        Assert.NotEqual(viejo.GetProperty("arbitro").GetString(), nuevo.GetProperty("arbitro").GetString());
        Assert.Equal(viejo.GetProperty("presentador").GetString(), nuevo.GetProperty("presentador").GetString());

        using var despues = await Post(c, "/api/cuentas/sala", beto, null);
        var igual = await despues.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(delOtro.GetProperty("arbitro").GetString(), igual.GetProperty("arbitro").GetString());
    }

    [Fact]
    public async Task Entrar_a_su_sala_da_sesion_de_arbitro_que_solo_alcanza_lo_suyo()
    {
        using var c = _fabrica.CreateDefaultClient();
        var cuenta = await CrearConfirmadaAsync(c, "ana@correo.com");

        using var entra = await Post(c, "/api/cuentas/sala/entrar", cuenta, null);
        Assert.Equal(HttpStatusCode.OK, entra.StatusCode);
        var arbitro = entra.Headers.GetValues("Set-Cookie").Single().Split(';')[0];

        using var yo = await Get(c, "/api/cuentas/yo", arbitro);
        Assert.Equal(HttpStatusCode.OK, yo.StatusCode);
        using var sala = await Post(c, "/api/cuentas/sala", arbitro, null);
        Assert.Equal(HttpStatusCode.OK, sala.StatusCode);

        // Es árbitro (puede crear partidas en su sala)…
        using var partida = await Post(c, "/api/partidas", arbitro, new { });
        Assert.NotEqual(HttpStatusCode.Unauthorized, partida.StatusCode);
        Assert.NotEqual(HttpStatusCode.Forbidden, partida.StatusCode);

        // …pero no alcanza lo del servidor (las invitaciones de la casa, del PIN).
        using var deLaCasa = await Post(c, "/api/invitaciones", arbitro, null);
        Assert.Equal(HttpStatusCode.Forbidden, deLaCasa.StatusCode);
    }

    [Fact]
    public async Task Cambiar_el_codigo_del_arbitro_saca_a_los_demas_pero_no_al_dueno()
    {
        using var c = _fabrica.CreateDefaultClient();
        var cuenta = await CrearConfirmadaAsync(c, "ana@correo.com");
        using var entra = await Post(c, "/api/cuentas/sala/entrar", cuenta, null);
        var dueno = entra.Headers.GetValues("Set-Cookie").Single().Split(';')[0];
        var codigo = (await entra.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("arbitro").GetString();

        using var otro = await c.PostAsJsonAsync("/api/sesion/codigo", new { codigo });
        Assert.Equal(HttpStatusCode.OK, otro.StatusCode);
        var invitado = otro.Headers.GetValues("Set-Cookie").Single().Split(';')[0];
        using var conInvitado = await Post(c, "/api/partidas", invitado, new { });
        Assert.NotEqual(HttpStatusCode.Unauthorized, conInvitado.StatusCode);

        using var cambia = await Post(c, "/api/cuentas/sala/cambiar", dueno, new { rol = "arbitro" });
        Assert.Equal(HttpStatusCode.OK, cambia.StatusCode);
        var renovada = cambia.Headers.GetValues("Set-Cookie").Single().Split(';')[0];

        using var invitadoAhora = await Post(c, "/api/partidas", invitado, new { });
        Assert.Equal(HttpStatusCode.Unauthorized, invitadoAhora.StatusCode);
        using var duenoAhora = await Get(c, "/api/cuentas/yo", renovada);
        Assert.Equal(HttpStatusCode.OK, duenoAhora.StatusCode);
    }

    [Fact]
    public async Task Cambiar_la_contrasena_cierra_tambien_la_sesion_de_arbitro_del_dueno()
    {
        using var c = _fabrica.CreateDefaultClient();
        var cuenta = await CrearConfirmadaAsync(c, "ana@correo.com");
        using var entra = await Post(c, "/api/cuentas/sala/entrar", cuenta, null);
        var arbitro = entra.Headers.GetValues("Set-Cookie").Single().Split(';')[0];
        using var antes = await Get(c, "/api/cuentas/yo", arbitro);
        Assert.Equal(HttpStatusCode.OK, antes.StatusCode);

        (await c.PostAsJsonAsync("/api/cuentas/olvide", new { correo = "ana@correo.com" })).Dispose();
        using var restablece = await c.PostAsJsonAsync("/api/cuentas/restablecer", new { correo = "ana@correo.com", codigo = _correo.UltimoCodigo("ana@correo.com"), contrasena = "Nueva-clave-1" });
        Assert.Equal(HttpStatusCode.NoContent, restablece.StatusCode);

        using var despues = await Get(c, "/api/cuentas/yo", arbitro);
        Assert.Equal(HttpStatusCode.Unauthorized, despues.StatusCode);
    }

    private static async Task<HttpResponseMessage> Post(HttpClient c, string url, string? cookie, object? cuerpo)
    {
        using var m = new HttpRequestMessage(HttpMethod.Post, url) { Content = JsonContent.Create(cuerpo ?? new { }) };
        if (cookie is not null)
        {
            m.Headers.Add("Cookie", cookie);
        }

        return await c.SendAsync(m);
    }

    private async Task<string> CrearConfirmadaAsync(HttpClient c, string correo)
    {
        (await c.PostAsJsonAsync("/api/cuentas", new { terminos = ServicioDeCuentas.VersionDeTerminos, nombre = "Ana", correo, contrasena = "Clave12345" })).Dispose();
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
