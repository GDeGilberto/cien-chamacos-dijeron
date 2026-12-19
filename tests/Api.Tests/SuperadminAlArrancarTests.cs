using System.Net;
using System.Net.Http.Json;
using System.Text.RegularExpressions;
using CienChamacos.Api.Cuentas;
using CienChamacos.Application;
using CienChamacos.Infrastructure.Persistencia;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace CienChamacos.Api.Tests;

/// <summary>R-ADM-02: al arrancar se crea el superadmin con una contraseña temporal por correo; con la temporal no hay sesión
/// hasta elegir una propia, y a las 24 horas caduca.</summary>
public sealed partial class SuperadminAlArrancarTests : IDisposable
{
    private const string Correo = "dueno@correo.com";
    private readonly CorreoFalso _correo = new();
    private readonly RelojManual _reloj = new(new DateTimeOffset(2027, 1, 10, 12, 0, 0, TimeSpan.Zero));
    private readonly List<FabricaDeJuego> _fabricas = [];

    public void Dispose()
    {
        foreach (var f in _fabricas)
        {
            f.Dispose();
        }
    }

    private FabricaDeJuego Fabrica(string? correoSuperadmin = Correo, bool correoActivo = true, Action<IServiceCollection>? extra = null)
    {
        _correo.Activo = correoActivo;
        var f = new FabricaDeJuego
        {
            UsarMotorReal = true,
            ServiciosExtra = s =>
            {
                s.RemoveAll<ICorreo>();
                s.AddSingleton<ICorreo>(_correo);
                s.RemoveAll<TimeProvider>();
                s.AddSingleton<TimeProvider>(_reloj);
                extra?.Invoke(s);
            },
        };
        if (correoSuperadmin is not null)
        {
            f.Ajustes["Juego:CorreoSuperadmin"] = correoSuperadmin;
        }

        _fabricas.Add(f);
        return f;
    }

    private static async Task<Cuenta?> CuentaAsync(FabricaDeJuego f, string correo)
    {
        await using var alcance = f.Services.CreateAsyncScope();
        return await alcance.ServiceProvider.GetRequiredService<UserManager<Cuenta>>().FindByEmailAsync(correo);
    }

    private string Temporal() => TemporalRegex().Match(_correo.Enviados.Last(e => e.Para == Correo).Texto).Groups[1].Value;

    [GeneratedRegex(@"Contraseña temporal: (\S+)")]
    private static partial Regex TemporalRegex();

    private static Task<HttpResponseMessage> Entrar(HttpClient c, string contrasena) =>
        c.PostAsJsonAsync("/api/cuentas/entrar", new { correo = Correo, contrasena });

    [Fact]
    public async Task Si_no_existe_la_cuenta_se_crea_superadmin_y_se_manda_la_temporal()
    {
        var f = Fabrica();
        _ = f.CreateDefaultClient();

        var cuenta = await CuentaAsync(f, Correo);
        Assert.NotNull(cuenta);
        Assert.Equal(RolDeCuenta.Superadmin, cuenta.Rol);
        Assert.True(cuenta.EmailConfirmed);
        Assert.NotNull(cuenta.TemporalVenceEpochMs);
        Assert.Equal(_reloj.GetUtcNow().AddHours(24).ToUnixTimeMilliseconds(), cuenta.TemporalVenceEpochMs);
        Assert.Single(_correo.Enviados);
        Assert.Equal(16, Temporal().Length);
    }

    [Fact]
    public async Task Reiniciar_no_repite_la_cuenta_ni_el_correo()
    {
        var f = Fabrica();
        _ = f.CreateDefaultClient();
        await using var alcance = f.Services.CreateAsyncScope();
        var cuentas = alcance.ServiceProvider.GetRequiredService<ServicioDeCuentas>();

        var otraVez = await cuentas.AsegurarSuperadminAsync(Correo, CancellationToken.None);

        Assert.Equal(ServicioDeCuentas.ResultadoDelSuperadmin.YaExiste, otraVez);
        Assert.Single(_correo.Enviados);
    }

    [Fact]
    public async Task Sin_correo_configurado_no_se_crea_nada()
    {
        var f = Fabrica(correoSuperadmin: null);
        _ = f.CreateDefaultClient();

        Assert.Null(await CuentaAsync(f, Correo));
        Assert.Empty(_correo.Enviados);
    }

    [Fact]
    public async Task Sin_proveedor_de_correo_no_se_crea_una_cuenta_con_contrasena_que_nadie_conoce()
    {
        var f = Fabrica(correoActivo: false);
        _ = f.CreateDefaultClient();

        Assert.Null(await CuentaAsync(f, Correo));
    }

    [Fact]
    public async Task Si_el_correo_no_sale_se_deshace_para_reintentar_en_el_proximo_arranque()
    {
        _correo.Falla = true;
        var f = Fabrica();
        _ = f.CreateDefaultClient();
        Assert.Null(await CuentaAsync(f, Correo));

        _correo.Falla = false;
        await using var alcance = f.Services.CreateAsyncScope();
        var resultado = await alcance.ServiceProvider.GetRequiredService<ServicioDeCuentas>().AsegurarSuperadminAsync(Correo, CancellationToken.None);

        Assert.Equal(ServicioDeCuentas.ResultadoDelSuperadmin.Creada, resultado);
        Assert.NotNull(await CuentaAsync(f, Correo));
    }

    [Fact]
    public async Task Una_cuenta_confirmada_solo_recibe_el_rol_y_no_le_llega_correo_ni_temporal()
    {
        var f = Fabrica(correoSuperadmin: null);
        using var c = f.CreateDefaultClient();
        (await c.PostAsJsonAsync("/api/cuentas", new { terminos = ServicioDeCuentas.VersionDeTerminos, nombre = "Dueño", correo = Correo, contrasena = "Clave12345" })).Dispose();
        (await c.PostAsJsonAsync("/api/cuentas/confirmar", new { correo = Correo, codigo = _correo.UltimoCodigo(Correo) })).Dispose();
        var antes = _correo.Enviados.Count;

        await using var alcance = f.Services.CreateAsyncScope();
        var resultado = await alcance.ServiceProvider.GetRequiredService<ServicioDeCuentas>().AsegurarSuperadminAsync(Correo, CancellationToken.None);

        Assert.Equal(ServicioDeCuentas.ResultadoDelSuperadmin.Promovida, resultado);
        Assert.Equal(antes, _correo.Enviados.Count);
        var cuenta = await CuentaAsync(f, Correo);
        Assert.Equal(RolDeCuenta.Superadmin, cuenta!.Rol);
        Assert.Null(cuenta.TemporalVenceEpochMs);
        using var entra = await Entrar(c, "Clave12345");
        Assert.Equal(HttpStatusCode.NoContent, entra.StatusCode);
    }

    [Fact]
    public async Task Una_cuenta_sin_confirmar_con_ese_correo_se_toma_con_temporal_y_la_contrasena_anterior_ya_no_sirve()
    {
        var f = Fabrica(correoSuperadmin: null);
        using var c = f.CreateDefaultClient();
        (await c.PostAsJsonAsync("/api/cuentas", new { terminos = ServicioDeCuentas.VersionDeTerminos, nombre = "Intruso", correo = Correo, contrasena = "Clave12345" })).Dispose();

        await using var alcance = f.Services.CreateAsyncScope();
        var resultado = await alcance.ServiceProvider.GetRequiredService<ServicioDeCuentas>().AsegurarSuperadminAsync(Correo, CancellationToken.None);

        Assert.Equal(ServicioDeCuentas.ResultadoDelSuperadmin.Creada, resultado);
        using var vieja = await Entrar(c, "Clave12345");
        Assert.Equal(HttpStatusCode.Unauthorized, vieja.StatusCode);
        using var nueva = await Entrar(c, Temporal());
        Assert.Equal(HttpStatusCode.Conflict, nueva.StatusCode);
    }

    [Fact]
    public async Task Con_la_temporal_no_hay_sesion_solo_un_aviso_de_que_debe_cambiarla()
    {
        var f = Fabrica();
        using var c = f.CreateDefaultClient();

        using var r = await Entrar(c, Temporal());

        Assert.Equal(HttpStatusCode.Conflict, r.StatusCode);
        Assert.False(r.Headers.Contains("Set-Cookie"));
        Assert.True((await r.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>()).GetProperty("debeCambiar").GetBoolean());
    }

    [Fact]
    public async Task Cambiar_la_temporal_abre_sesion_de_superadmin_y_la_temporal_deja_de_servir()
    {
        var f = Fabrica();
        using var c = f.CreateDefaultClient();
        var temporal = Temporal();

        using var cambia = await c.PostAsJsonAsync("/api/cuentas/contrasena-temporal", new { correo = Correo, temporal, nueva = "MiClave2027" });

        Assert.Equal(HttpStatusCode.NoContent, cambia.StatusCode);
        var cookie = cambia.Headers.GetValues("Set-Cookie").Single().Split(';')[0];
        using var m = new HttpRequestMessage(HttpMethod.Get, "/api/admin/acceso");
        m.Headers.Add("Cookie", cookie);
        using var acceso = await c.SendAsync(m);
        Assert.Equal(HttpStatusCode.NoContent, acceso.StatusCode);
        using var vieja = await Entrar(c, temporal);
        Assert.Equal(HttpStatusCode.Unauthorized, vieja.StatusCode);
        using var propia = await Entrar(c, "MiClave2027");
        Assert.Equal(HttpStatusCode.NoContent, propia.StatusCode);
        Assert.Null((await CuentaAsync(f, Correo))!.TemporalVenceEpochMs);
    }

    [Theory]
    [InlineData("corta")]
    [InlineData("sinnumeroonimayus")]
    public async Task Una_contrasena_nueva_que_no_cumple_no_gasta_la_temporal(string nueva)
    {
        var f = Fabrica();
        using var c = f.CreateDefaultClient();
        var temporal = Temporal();

        using var mala = await c.PostAsJsonAsync("/api/cuentas/contrasena-temporal", new { correo = Correo, temporal, nueva });
        Assert.Equal(HttpStatusCode.BadRequest, mala.StatusCode);

        using var buena = await c.PostAsJsonAsync("/api/cuentas/contrasena-temporal", new { correo = Correo, temporal, nueva = "MiClave2027" });
        Assert.Equal(HttpStatusCode.NoContent, buena.StatusCode);
    }

    [Fact]
    public async Task La_nueva_no_puede_ser_la_misma_temporal()
    {
        var f = Fabrica();
        using var c = f.CreateDefaultClient();
        var temporal = Temporal();

        using var r = await c.PostAsJsonAsync("/api/cuentas/contrasena-temporal", new { correo = Correo, temporal, nueva = temporal });

        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
    }

    [Fact]
    public async Task Una_temporal_equivocada_no_cambia_nada()
    {
        var f = Fabrica();
        using var c = f.CreateDefaultClient();

        using var r = await c.PostAsJsonAsync("/api/cuentas/contrasena-temporal", new { correo = Correo, temporal = "Incorrecta123", nueva = "MiClave2027" });

        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
        Assert.NotNull((await CuentaAsync(f, Correo))!.TemporalVenceEpochMs);
    }

    [Fact]
    public async Task A_las_24_horas_la_temporal_caduca_para_entrar_y_para_cambiarla()
    {
        var f = Fabrica();
        using var c = f.CreateDefaultClient();
        var temporal = Temporal();
        _reloj.Advance(TimeSpan.FromHours(24) + TimeSpan.FromSeconds(1));

        using var entra = await Entrar(c, temporal);
        using var cambia = await c.PostAsJsonAsync("/api/cuentas/contrasena-temporal", new { correo = Correo, temporal, nueva = "MiClave2027" });

        Assert.Equal(HttpStatusCode.Unauthorized, entra.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, cambia.StatusCode);
    }

    [Fact]
    public async Task Antes_de_las_24_horas_todavia_sirve()
    {
        var f = Fabrica();
        using var c = f.CreateDefaultClient();
        var temporal = Temporal();
        _reloj.Advance(TimeSpan.FromHours(23));

        using var entra = await Entrar(c, temporal);

        Assert.Equal(HttpStatusCode.Conflict, entra.StatusCode);
    }

    [Fact]
    public async Task Recuperar_la_contrasena_por_codigo_tambien_quita_la_temporal()
    {
        var f = Fabrica();
        using var c = f.CreateDefaultClient();
        (await c.PostAsJsonAsync("/api/cuentas/olvide", new { correo = Correo })).Dispose();

        using var r = await c.PostAsJsonAsync("/api/cuentas/restablecer", new { correo = Correo, codigo = _correo.UltimoCodigo(Correo), contrasena = "Recuperada2027" });

        Assert.Equal(HttpStatusCode.NoContent, r.StatusCode);
        Assert.Null((await CuentaAsync(f, Correo))!.TemporalVenceEpochMs);
        using var entra = await Entrar(c, "Recuperada2027");
        Assert.Equal(HttpStatusCode.NoContent, entra.StatusCode);
    }

    [Fact]
    public async Task Hay_un_solo_superadmin_aunque_cambie_el_correo_configurado()
    {
        var f = Fabrica();
        _ = f.CreateDefaultClient();
        await using var alcance = f.Services.CreateAsyncScope();

        var otro = await alcance.ServiceProvider.GetRequiredService<ServicioDeCuentas>().AsegurarSuperadminAsync("otro@correo.com", CancellationToken.None);

        Assert.Equal(ServicioDeCuentas.ResultadoDelSuperadmin.YaExiste, otro);
        Assert.Null(await CuentaAsync(f, "otro@correo.com"));
    }

    private sealed class RelojManual(DateTimeOffset inicio) : TimeProvider
    {
        private DateTimeOffset _ahora = inicio;

        public override DateTimeOffset GetUtcNow() => _ahora;

        public void Advance(TimeSpan t) => _ahora += t;
    }

    private sealed partial class CorreoFalso : ICorreo
    {
        public bool Activo { get; set; } = true;

        public bool Falla { get; set; }

        public bool Disponible => Activo;

        public List<(string Para, string Texto)> Enviados { get; } = [];

        public Task EnviarAsync(string para, string asunto, string texto, CancellationToken ct)
        {
            if (Falla)
            {
                throw new InvalidOperationException("Brevo caído");
            }

            Enviados.Add((para, texto));
            return Task.CompletedTask;
        }

        public string UltimoCodigo(string para) =>
            Codigo().Match(Enviados.Last(e => e.Para == para).Texto).Groups[1].Value;

        [GeneratedRegex(@"(\d{6})")]
        private static partial Regex Codigo();
    }
}
