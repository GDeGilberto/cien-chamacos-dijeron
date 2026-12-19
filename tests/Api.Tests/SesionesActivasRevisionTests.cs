using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CienChamacos.Application;
using CienChamacos.Domain;
using CienChamacos.Infrastructure.Persistencia;
using Microsoft.AspNetCore.SignalR.Client;

namespace CienChamacos.Api.Tests;

/// <summary>Lo que dejó la revisión de seguridad (R-ADM-14, R-ADM-27): quitar el rol corta todo lo que el admin tomó, la sala del superadmin
/// no se administra y la contraseña de confirmación tiene su límite de intentos.</summary>
public sealed partial class SesionesActivasTests
{
    private async Task<(string Cookie, string Sala, string Partida)> SalaDelSuperadminAsync()
    {
        var superadmin = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Superadmin, "dueno@correo.com");
        using var entra = await PedirAsync(HttpMethod.Post, "/api/cuentas/sala/entrar", superadmin);
        entra.EnsureSuccessStatusCode();
        var cookie = entra.Headers.GetValues("Set-Cookie").Single().Split(';')[0];
        var partida = await _fabrica.CrearPartidaAsync(cookie);
        var duenoId = await IdDeAsync("dueno@correo.com");
        var sala = (await Servicio<ServicioDeSalas>().AbiertasAsync(default)).Single(s => s.AnfitrionId == duenoId).Id;
        return (superadmin, sala, partida);
    }

    [Fact]
    public async Task Quitar_el_rol_a_un_admin_que_tomo_el_control_le_cierra_la_sesion_y_le_corta_la_conexion()
    {
        using var tomar = await PedirAsync(HttpMethod.Post, $"/api/admin/sesiones/{_salaId}/tomar", _cookieAdmin);
        var cookieTomada = tomar.Headers.GetValues("Set-Cookie").Single().Split(';')[0];
        await using var admin = await _fabrica.ConectarAsync(cookieTomada, "admin-uno-aaaaaa");
        Assert.Equal("Tomado", (await admin.TomarControlAsync(Rol.Staff)).GetProperty("estado").GetString());
        await admin.UnirseAsync(_partida, Rol.Staff);
        var superadmin = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Superadmin, "dueno@correo.com");

        using var quita = await PedirAsync(HttpMethod.Put, $"/api/admin/usuarios/{await IdDeAsync("luis@correo.com")}/rol", superadmin, new { rol = "ninguno", contrasenaActual = Clave });

        Assert.Equal(HttpStatusCode.NoContent, quita.StatusCode);
        await EsperarAsync(() => admin.Conexion.State == HubConnectionState.Disconnected);
        // La cookie que guardó ya no vale: no vuelve a entrar con ella.
        using var conLaVieja = await PedirAsync(HttpMethod.Get, "/api/admin/acceso", cookieTomada);
        Assert.Equal(HttpStatusCode.Unauthorized, conLaVieja.StatusCode);
        await using var nueva = await _fabrica.ConectarAsync(cookieTomada, "admin-dos-aaaaaa");
        await Assert.ThrowsAnyAsync<Exception>(() => nueva.TomarControlAsync(Rol.Staff));
    }

    [Fact]
    public async Task La_sala_del_superadmin_no_sale_en_la_lista_ni_se_administra_pero_el_superadmin_si_puede()
    {
        var (superadmin, sala, _) = await SalaDelSuperadminAsync();
        await using var conectado = await _fabrica.ConectarAsync(await CookieDeSuSalaAsync("dueno@correo.com"), "dueno-uno-aaaaaa");

        using var lista = await PedirAsync(HttpMethod.Get, "/api/admin/sesiones", _cookieAdmin);
        var ids = (await lista.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("salas").EnumerateArray().Select(s => s.GetProperty("id").GetString()).ToList();

        Assert.DoesNotContain(sala, ids);
        foreach (var (metodo, ruta, cuerpo) in new (HttpMethod, string, object?)[]
        {
            (HttpMethod.Get, $"/api/admin/sesiones/{sala}", null),
            (HttpMethod.Post, $"/api/admin/sesiones/{sala}/tomar", null),
            (HttpMethod.Post, $"/api/admin/sesiones/{sala}/cambiar-codigos", new { }),
            (HttpMethod.Post, $"/api/admin/sesiones/{sala}/desconectar", new { }),
            (HttpMethod.Post, $"/api/admin/sesiones/{sala}/terminar-partida", new { contrasena = Clave }),
            (HttpMethod.Post, $"/api/admin/sesiones/{sala}/cerrar", new { contrasena = Clave }),
        })
        {
            using var r = await PedirAsync(metodo, ruta, _cookieAdmin, cuerpo);
            Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode);
            Assert.Equal("superadmin", (await r.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString());
        }

        Assert.NotNull(await Servicio<ServicioDeSalas>().AbiertaAsync(sala, default));
        Assert.Equal(HubConnectionState.Connected, conectado.Conexion.State);
        using var propia = await PedirAsync(HttpMethod.Get, $"/api/admin/sesiones/{sala}", superadmin);
        Assert.Equal(HttpStatusCode.OK, propia.StatusCode);
        Assert.DoesNotContain(await AuditoriaAsync(), a => a.Objetivo == sala);
    }

    [Fact]
    public async Task Otro_admin_no_puede_mirar_ni_tomar_la_sala_del_superadmin_por_el_hub()
    {
        var (_, sala, _) = await SalaDelSuperadminAsync();
        await using var admin = await _fabrica.ConectarAsync(_cookieAdmin, "admin-uno-aaaaaa");

        await Assert.ThrowsAnyAsync<Exception>(() => admin.Conexion.InvokeAsync<object>("Espiar", sala));

        // «tomar» ya responde 403 (arriba); aquí solo se comprueba que la cookie de admin no abre la sala por otra puerta.
        using var tomar = await PedirAsync(HttpMethod.Post, $"/api/admin/sesiones/{sala}/tomar", _cookieAdmin);
        Assert.Equal(HttpStatusCode.Forbidden, tomar.StatusCode);
    }

    [Fact]
    public async Task Cinco_contrasenas_malas_seguidas_dan_429_y_no_bloquean_el_login_del_admin()
    {
        HttpStatusCode ultimo = default;
        for (var i = 0; i < 6; i++)
        {
            using var r = await PedirAsync(HttpMethod.Post, $"/api/admin/sesiones/{_salaId}/cerrar", _cookieAdmin, new { contrasena = "Mala" + i });
            ultimo = r.StatusCode;
        }

        Assert.Equal(HttpStatusCode.TooManyRequests, ultimo);
        Assert.NotNull(await Servicio<ServicioDeSalas>().AbiertaAsync(_salaId, default));
        _ = await LoguearAsync("luis@correo.com"); // el login real sigue sirviendo (no se gastó el bloqueo de Identity)
    }
}
