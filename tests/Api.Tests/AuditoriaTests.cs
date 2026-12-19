using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Json;
using CienChamacos.Api.Administracion;
using CienChamacos.Api.Cuentas;
using CienChamacos.Infrastructure.Persistencia;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace CienChamacos.Api.Tests;

/// <summary>R-ADM-06: la auditoría solo agrega, y solo el superadmin la lee.</summary>
public sealed class AuditoriaTests : IDisposable
{
    private readonly FabricaDeJuego _fabrica = new() { UsarMotorReal = true };

    public void Dispose() => _fabrica.Dispose();

    private async Task RegistrarAsync(string? cuentaId, string accion, string? objetivo = null, string? detalle = null)
    {
        await using var alcance = _fabrica.Services.CreateAsyncScope();
        var actor = cuentaId is null ? null : new ClaimsPrincipal(new ClaimsIdentity([new Claim(EndpointsDeCuentas.ClaimCuenta, cuentaId)], "prueba"));
        await alcance.ServiceProvider.GetRequiredService<ServicioDeAuditoria>().RegistrarAsync(actor, accion, objetivo, detalle);
    }

    private async Task<HttpResponseMessage> LeerAsync(string? cookie, string ruta = "/api/admin/auditoria")
    {
        using var c = _fabrica.ClienteSinCookies();
        using var m = new HttpRequestMessage(HttpMethod.Get, ruta);
        if (cookie is not null)
        {
            m.Headers.Add("Cookie", cookie);
        }

        return await c.SendAsync(m);
    }

    private async Task<string> IdDeAsync(string correo)
    {
        await using var alcance = _fabrica.Services.CreateAsyncScope();
        return (await alcance.ServiceProvider.GetRequiredService<Microsoft.AspNetCore.Identity.UserManager<Cuenta>>().FindByEmailAsync(correo))!.Id;
    }

    [Fact]
    public async Task El_superadmin_lee_lo_mas_nuevo_primero_con_quien_lo_hizo()
    {
        var cookie = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Superadmin, "dueno@correo.com");
        await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Admin, "luis@correo.com");
        var luis = await IdDeAsync("luis@correo.com");
        await RegistrarAsync(luis, "dar-rol", "beto@correo.com", "admin");
        await RegistrarAsync(luis, "cerrar-sala", "sala-9");

        using var r = await LeerAsync(cookie);

        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        var registros = (await r.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("registros").EnumerateArray().ToList();
        Assert.Equal(["cerrar-sala", "dar-rol"], registros.Select(x => x.GetProperty("accion").GetString()));
        Assert.Equal("luis@correo.com", registros[0].GetProperty("actor").GetString());
        Assert.Equal("beto@correo.com", registros[1].GetProperty("objetivo").GetString());
    }

    [Fact]
    public async Task Pagina_con_antes_y_respeta_el_tope()
    {
        var cookie = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Superadmin, "dueno@correo.com");
        for (var i = 0; i < 5; i++)
        {
            await RegistrarAsync(null, "accion-" + i);
        }

        using var primera = await LeerAsync(cookie, "/api/admin/auditoria?cuantas=2");
        var p1 = await primera.Content.ReadFromJsonAsync<JsonElement>();
        using var segunda = await LeerAsync(cookie, "/api/admin/auditoria?cuantas=2&antes=" + p1.GetProperty("siguiente").GetInt64());
        var p2 = await segunda.Content.ReadFromJsonAsync<JsonElement>();

        Assert.Equal(["accion-4", "accion-3"], p1.GetProperty("registros").EnumerateArray().Select(x => x.GetProperty("accion").GetString()));
        Assert.Equal(["accion-2", "accion-1"], p2.GetProperty("registros").EnumerateArray().Select(x => x.GetProperty("accion").GetString()));
        using var enorme = await LeerAsync(cookie, "/api/admin/auditoria?cuantas=100000");
        Assert.Equal(HttpStatusCode.OK, enorme.StatusCode);
    }

    [Fact]
    public async Task Un_admin_que_no_es_superadmin_recibe_403_y_sin_sesion_401()
    {
        var admin = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Admin, "luis@correo.com");
        await RegistrarAsync(null, "dar-rol", "x");

        using var comoAdmin = await LeerAsync(admin);
        using var anonimo = await LeerAsync(null);

        Assert.Equal(HttpStatusCode.Forbidden, comoAdmin.StatusCode);
        Assert.DoesNotContain("dar-rol", await comoAdmin.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        Assert.Equal(HttpStatusCode.Unauthorized, anonimo.StatusCode);
    }

    [Fact]
    public async Task La_fila_sigue_diciendo_quien_fue_aunque_su_cuenta_se_elimine_y_el_detalle_se_corta_a_500()
    {
        await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Admin, "luis@correo.com");
        var luis = await IdDeAsync("luis@correo.com");
        await RegistrarAsync(luis, "eliminar-cuenta", "beto@correo.com", new string('x', 800));

        await using (var alcance = _fabrica.Services.CreateAsyncScope())
        {
            var usuarios = alcance.ServiceProvider.GetRequiredService<Microsoft.AspNetCore.Identity.UserManager<Cuenta>>();
            await usuarios.DeleteAsync((await usuarios.FindByIdAsync(luis))!);
        }

        await using var scope = _fabrica.Services.CreateAsyncScope();
        await using var db = await scope.ServiceProvider.GetRequiredService<IDbContextFactory<JuegoDbContext>>().CreateDbContextAsync();
        var fila = await db.Auditoria.SingleAsync();
        Assert.Equal("luis@correo.com", fila.ActorCorreo);
        Assert.Equal(500, fila.Detalle!.Length);
    }
}
