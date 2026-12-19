using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CienChamacos.Api.Administracion;
using CienChamacos.Api.Salas;
using CienChamacos.Domain;
using CienChamacos.Infrastructure.Persistencia;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace CienChamacos.Api.Tests;

/// <summary>Lo que dejó la revisión de seguridad (R-ADM-13, R-ADM-14): el correo de un admin solo lo cambia el superadmin o él mismo, un cambio de
/// rol que no se guarda no responde 204 y un correo nuevo borra los códigos viejos.</summary>
public sealed partial class UsuariosAdminTests
{
    [Fact]
    public async Task El_correo_de_un_admin_lo_cambia_solo_el_superadmin_y_otro_admin_recibe_403()
    {
        var luis = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Admin, "luis@correo.com");
        await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Admin, "carmen@correo.com");
        var superadmin = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Superadmin, "dueno@correo.com");
        var carmen = await IdAsync("carmen@correo.com");

        using var deAdmin = await EnviarAsync(HttpMethod.Post, $"/api/admin/usuarios/{carmen}/correo", luis, new { contrasenaActual = Clave, correoNuevo = "ladron@correo.com" });
        using var confirmaDeAdmin = await EnviarAsync(HttpMethod.Post, $"/api/admin/usuarios/{carmen}/correo/confirmar", luis, new { contrasenaActual = Clave, codigo = "123456" });
        using var deSuperadmin = await EnviarAsync(HttpMethod.Post, $"/api/admin/usuarios/{carmen}/correo", superadmin, new { contrasenaActual = Clave, correoNuevo = "carmen.nueva@correo.com" });

        Assert.Equal(HttpStatusCode.Forbidden, deAdmin.StatusCode);
        Assert.Equal("solo-superadmin", (await deAdmin.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString());
        Assert.Equal(HttpStatusCode.Forbidden, confirmaDeAdmin.StatusCode);
        Assert.DoesNotContain(_correo.Enviados, e => e.Para == "ladron@correo.com");
        Assert.Equal(HttpStatusCode.Accepted, deSuperadmin.StatusCode);
        Assert.Equal("carmen@correo.com", (await CuentaAsync(carmen))!.Email);
    }

    [Fact]
    public async Task Confirmar_el_correo_nuevo_borra_los_codigos_que_ya_habian_salido()
    {
        var luis = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Admin, "luis@correo.com");
        await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Ninguno, "ana@correo.com");
        var ana = await IdAsync("ana@correo.com");
        await using (var db = await _fabrica.Services.GetRequiredService<IDbContextFactory<JuegoDbContext>>().CreateDbContextAsync())
        {
            // Un código de recuperar contraseña que ya salió al correo viejo.
            db.CodigosDeCuenta.Add(new CodigoDeCuentaFila { CuentaId = ana, Proposito = "recuperar", Huella = "x", VenceEpochMs = long.MaxValue });
            await db.SaveChangesAsync();
        }

        using var pide = await EnviarAsync(HttpMethod.Post, $"/api/admin/usuarios/{ana}/correo", luis, new { contrasenaActual = Clave, correoNuevo = "ana.nueva@correo.com" });
        using var confirma = await EnviarAsync(HttpMethod.Post, $"/api/admin/usuarios/{ana}/correo/confirmar", luis, new { contrasenaActual = Clave, codigo = _correo.UltimoCodigo("ana.nueva@correo.com") });

        Assert.Equal(HttpStatusCode.OK, confirma.StatusCode);
        await using var consulta = await _fabrica.Services.GetRequiredService<IDbContextFactory<JuegoDbContext>>().CreateDbContextAsync();
        Assert.False(await consulta.CodigosDeCuenta.AnyAsync(c => c.CuentaId == ana));
    }

    [Fact]
    public async Task Un_cambio_de_rol_que_no_se_guarda_no_es_un_exito()
    {
        await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Admin, "luis@correo.com");
        var id = await IdAsync("luis@correo.com");
        await using var alcance = _fabrica.Services.CreateAsyncScope();
        var usuarios = alcance.ServiceProvider.GetRequiredService<UserManager<Cuenta>>();
        var viejo = (await usuarios.FindByIdAsync(id))!;
        // Otro cambio a la vez: la copia que tiene el servicio quedó vieja y Identity rechaza guardarla.
        await using (var otro = _fabrica.Services.CreateAsyncScope())
        {
            var misma = (await otro.ServiceProvider.GetRequiredService<UserManager<Cuenta>>().FindByIdAsync(id))!;
            misma.Nombre = "Cambiado";
            Assert.True((await otro.ServiceProvider.GetRequiredService<UserManager<Cuenta>>().UpdateAsync(misma)).Succeeded);
        }

        var resultado = await alcance.ServiceProvider.GetRequiredService<ServicioDeUsuarios>().PonerRolAsync(viejo, RolDeCuenta.Ninguno);

        Assert.Equal(ServicioDeUsuarios.ResultadoDelRol.Fallo, resultado);
        Assert.Equal(RolDeCuenta.Admin, viejo.Rol);
        Assert.Equal(RolDeCuenta.Admin, (await CuentaAsync(id))!.Rol);
    }

    [Fact]
    public async Task Cambiar_el_correo_de_alguien_le_corta_las_conexiones_abiertas()
    {
        var luis = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Admin, "luis@correo.com");
        await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Ninguno, "ana@correo.com");
        var ana = await IdAsync("ana@correo.com");
        var abierta = new ContextoFalso("c1", ana);
        _fabrica.Services.GetRequiredService<ConexionesDeSala>().Registrar(abierta, "sala-x", Rol.Staff);
        using var pide = await EnviarAsync(HttpMethod.Post, $"/api/admin/usuarios/{ana}/correo", luis, new { contrasenaActual = Clave, correoNuevo = "ana.nueva@correo.com" });

        using var confirma = await EnviarAsync(HttpMethod.Post, $"/api/admin/usuarios/{ana}/correo/confirmar", luis, new { contrasenaActual = Clave, codigo = _correo.UltimoCodigo("ana.nueva@correo.com") });

        Assert.Equal(HttpStatusCode.OK, confirma.StatusCode);
        Assert.True(abierta.Abortada);
    }

    [Fact]
    public async Task La_contrasena_temporal_no_gasta_el_cupo_por_correo_asi_que_nadie_bloquea_al_superadmin()
    {
        using var c = _fabrica.ClienteSinCookies();
        var estados = new List<HttpStatusCode>();
        for (var i = 0; i < 6; i++)
        {
            using var r = await c.PostAsJsonAsync("/api/cuentas/contrasena-temporal", new { correo = "dueno@correo.com", temporal = "Mala" + i, nueva = "Nueva12345" });
            estados.Add(r.StatusCode);
        }

        Assert.All(estados, e => Assert.Equal(HttpStatusCode.BadRequest, e));
        Assert.True(_fabrica.Services.GetRequiredService<CienChamacos.Api.Sesion.LimitesDePin>().PorCorreo.IntentarConsumir("dueno@correo.com", out _) is not null);
    }
}
