using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using CienChamacos.Api.Cuentas;
using CienChamacos.Application;
using CienChamacos.Infrastructure.Persistencia;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace CienChamacos.Api.Tests;

/// <summary>R-ADM-01: el rol de administración vive en la base de datos y se consulta en cada petición. Sin rol, 403 (401 sin sesión)
/// aunque la pantalla esté oculta; quitar el rol vale desde la siguiente petición, sin esperar a que caduque la cookie.</summary>
public sealed partial class RolesDeAdministracionTests : IDisposable
{
    private readonly CorreoFalso _correo = new();
    private readonly FabricaDeJuego _fabrica;

    public RolesDeAdministracionTests()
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

    public void Dispose() => _fabrica.Dispose();

    private async Task<string> CuentaAsync(string correo)
    {
        using var c = _fabrica.CreateDefaultClient();
        (await c.PostAsJsonAsync("/api/cuentas", new { terminos = ServicioDeCuentas.VersionDeTerminos, nombre = "Ana", correo, contrasena = "Clave12345" })).Dispose();
        using var confirma = await c.PostAsJsonAsync("/api/cuentas/confirmar", new { correo, codigo = _correo.UltimoCodigo(correo) });
        confirma.EnsureSuccessStatusCode();
        return confirma.Headers.GetValues("Set-Cookie").Single().Split(';')[0];
    }

    private async Task PonerRolAsync(string correo, RolDeCuenta rol)
    {
        var fabrica = _fabrica.Services.GetRequiredService<IDbContextFactory<JuegoDbContext>>();
        await using var db = await fabrica.CreateDbContextAsync();
        var cuenta = await db.Users.SingleAsync(u => u.Email == correo);
        cuenta.Rol = rol;
        await db.SaveChangesAsync();
    }

    private async Task<HttpResponseMessage> GetAsync(string ruta, string? cookie)
    {
        using var c = _fabrica.CreateDefaultClient();
        using var m = new HttpRequestMessage(HttpMethod.Get, ruta);
        if (cookie is not null)
        {
            m.Headers.Add("Cookie", cookie);
        }

        return await c.SendAsync(m);
    }

    [Fact]
    public async Task Sin_sesion_el_acceso_de_administracion_es_401()
    {
        using var r = await GetAsync("/api/admin/acceso", null);

        Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode);
    }

    [Fact]
    public async Task Una_cuenta_sin_rol_recibe_403_aunque_tenga_sesion()
    {
        var cookie = await CuentaAsync("ana@correo.com");

        using var r = await GetAsync("/api/admin/acceso", cookie);

        Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode);
    }

    [Theory]
    [InlineData(RolDeCuenta.Admin)]
    [InlineData(RolDeCuenta.Superadmin)]
    public async Task Admin_y_superadmin_entran(RolDeCuenta rol)
    {
        var cookie = await CuentaAsync("ana@correo.com");
        await PonerRolAsync("ana@correo.com", rol);

        using var r = await GetAsync("/api/admin/acceso", cookie);

        Assert.Equal(HttpStatusCode.NoContent, r.StatusCode);
    }

    [Fact]
    public async Task Quitar_el_rol_vale_desde_la_siguiente_peticion_con_la_misma_cookie()
    {
        var cookie = await CuentaAsync("ana@correo.com");
        await PonerRolAsync("ana@correo.com", RolDeCuenta.Admin);
        using (var antes = await GetAsync("/api/admin/acceso", cookie))
        {
            Assert.Equal(HttpStatusCode.NoContent, antes.StatusCode);
        }

        await PonerRolAsync("ana@correo.com", RolDeCuenta.Ninguno);

        using var despues = await GetAsync("/api/admin/acceso", cookie);
        Assert.Equal(HttpStatusCode.Forbidden, despues.StatusCode);
    }

    [Fact]
    public async Task Dar_el_rol_tambien_vale_de_inmediato_sin_volver_a_entrar()
    {
        var cookie = await CuentaAsync("ana@correo.com");
        using (var antes = await GetAsync("/api/admin/acceso", cookie))
        {
            Assert.Equal(HttpStatusCode.Forbidden, antes.StatusCode);
        }

        await PonerRolAsync("ana@correo.com", RolDeCuenta.Admin);

        using var despues = await GetAsync("/api/admin/acceso", cookie);
        Assert.Equal(HttpStatusCode.NoContent, despues.StatusCode);
    }

    [Fact]
    public async Task La_cookie_de_arbitro_de_su_propia_sala_tambien_sirve_para_un_admin_y_no_para_quien_no_lo_es()
    {
        var cookieCuenta = await CuentaAsync("ana@correo.com");
        using var c = _fabrica.CreateDefaultClient();
        using var m = new HttpRequestMessage(HttpMethod.Post, "/api/cuentas/sala/entrar");
        m.Headers.Add("Cookie", cookieCuenta);
        using var entra = await c.SendAsync(m);
        entra.EnsureSuccessStatusCode();
        var cookieSala = entra.Headers.GetValues("Set-Cookie").Single().Split(';')[0];

        using (var sinRol = await GetAsync("/api/admin/acceso", cookieSala))
        {
            Assert.Equal(HttpStatusCode.Forbidden, sinRol.StatusCode);
        }

        await PonerRolAsync("ana@correo.com", RolDeCuenta.Admin);
        using var conRol = await GetAsync("/api/admin/acceso", cookieSala);
        Assert.Equal(HttpStatusCode.NoContent, conRol.StatusCode);
    }

    [Fact]
    public async Task Un_invitado_con_codigo_de_sala_nunca_pasa()
    {
        var cookieCuenta = await CuentaAsync("ana@correo.com");
        using var c = _fabrica.CreateDefaultClient();
        using var m = new HttpRequestMessage(HttpMethod.Post, "/api/cuentas/sala/entrar");
        m.Headers.Add("Cookie", cookieCuenta);
        using var entra = await c.SendAsync(m);
        var codigo = (await entra.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("arbitro").GetString();
        using var sinCookies = _fabrica.ClienteSinCookies();
        using var invitado = await sinCookies.PostAsJsonAsync("/api/sesion/codigo", new { codigo });
        var cookieInvitado = invitado.Headers.GetValues("Set-Cookie").Single(h => h.StartsWith("cc_sesion=", StringComparison.Ordinal)).Split(';')[0];
        await PonerRolAsync("ana@correo.com", RolDeCuenta.Superadmin);

        using var r = await GetAsync("/api/admin/acceso", cookieInvitado);

        Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode);
    }

    [Theory]
    [InlineData(RolDeCuenta.Ninguno, "ninguno")]
    [InlineData(RolDeCuenta.Admin, "admin")]
    [InlineData(RolDeCuenta.Superadmin, "superadmin")]
    public async Task Yo_dice_el_rol_vigente(RolDeCuenta rol, string esperado)
    {
        var cookie = await CuentaAsync("ana@correo.com");
        await PonerRolAsync("ana@correo.com", rol);

        using var r = await GetAsync("/api/cuentas/yo", cookie);

        r.EnsureSuccessStatusCode();
        Assert.Equal(esperado, (await r.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("rol").GetString());
    }

    [Fact]
    public async Task La_base_no_deja_tener_dos_superadmin()
    {
        await CuentaAsync("ana@correo.com");
        await CuentaAsync("luis@correo.com");
        await PonerRolAsync("ana@correo.com", RolDeCuenta.Superadmin);

        await Assert.ThrowsAsync<DbUpdateException>(() => PonerRolAsync("luis@correo.com", RolDeCuenta.Superadmin));
    }

    [Fact]
    public async Task Una_cuenta_sin_confirmar_no_tiene_rol_aunque_la_base_lo_diga()
    {
        using var c = _fabrica.CreateDefaultClient();
        (await c.PostAsJsonAsync("/api/cuentas", new { terminos = ServicioDeCuentas.VersionDeTerminos, nombre = "Ana", correo = "ana@correo.com", contrasena = "Clave12345" })).Dispose();
        await PonerRolAsync("ana@correo.com", RolDeCuenta.Superadmin);
        await using var alcance = _fabrica.Services.CreateAsyncScope();
        var cuentas = alcance.ServiceProvider.GetRequiredService<ServicioDeCuentas>();
        var id = (await cuentas.PorIdAsync((await alcance.ServiceProvider.GetRequiredService<Microsoft.AspNetCore.Identity.UserManager<Cuenta>>().FindByEmailAsync("ana@correo.com"))!.Id))!.Id;

        Assert.Equal(RolDeCuenta.Ninguno, await cuentas.RolDeAsync(id));
        Assert.Equal(RolDeCuenta.Ninguno, await cuentas.RolDeAsync(null));
        Assert.Equal(RolDeCuenta.Ninguno, await cuentas.RolDeAsync("no-existe"));
    }

    private sealed partial class CorreoFalso : ICorreo
    {
        public bool Disponible => true;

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
