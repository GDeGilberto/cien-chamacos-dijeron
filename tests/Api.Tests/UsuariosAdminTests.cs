using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Json;
using System.Text.RegularExpressions;
using CienChamacos.Api.Cuentas;
using CienChamacos.Api.Salas;
using CienChamacos.Application;
using CienChamacos.Domain;
using CienChamacos.Infrastructure.Persistencia;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace CienChamacos.Api.Tests;

/// <summary>R-ADM-10 a R-ADM-13: la pantalla Usuarios. Un admin administra a otro admin; nadie administra al superadmin ni a sí mismo desde
/// ahí; las acciones sensibles piden la contraseña de quien actúa; todo queda en la auditoría.</summary>
public sealed partial class UsuariosAdminTests : IDisposable
{
    private const string Clave = "Clave12345";
    private readonly CorreoFalso _correo = new();
    private readonly FabricaDeJuego _fabrica;

    public UsuariosAdminTests()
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

    private static HttpMethod Patch => HttpMethod.Patch;

    public void Dispose() => _fabrica.Dispose();

    private async Task<HttpResponseMessage> EnviarAsync(HttpMethod metodo, string ruta, string? cookie, object? cuerpo = null)
    {
        using var c = _fabrica.ClienteSinCookies();
        using var m = new HttpRequestMessage(metodo, ruta);
        if (cookie is not null)
        {
            m.Headers.Add("Cookie", cookie);
        }

        if (cuerpo is not null)
        {
            m.Content = JsonContent.Create(cuerpo);
        }

        return await c.SendAsync(m);
    }

    private async Task<string> IdAsync(string correo)
    {
        await using var db = await _fabrica.Services.GetRequiredService<IDbContextFactory<JuegoDbContext>>().CreateDbContextAsync();
        return await db.Users.Where(u => u.Email == correo).Select(u => u.Id).SingleAsync();
    }

    private async Task<Cuenta?> CuentaAsync(string id)
    {
        await using var db = await _fabrica.Services.GetRequiredService<IDbContextFactory<JuegoDbContext>>().CreateDbContextAsync();
        return await db.Users.AsNoTracking().SingleOrDefaultAsync(u => u.Id == id);
    }

    private async Task<List<(string Accion, string? Objetivo, string? Actor)>> AuditoriaAsync()
    {
        await using var db = await _fabrica.Services.GetRequiredService<IDbContextFactory<JuegoDbContext>>().CreateDbContextAsync();
        return [.. (await db.Auditoria.OrderBy(a => a.Id).ToListAsync()).Select(a => (a.Accion, a.Objetivo, a.ActorCorreo))];
    }

    private async Task<string> EntrarAsync(string correo, string contrasena = Clave)
    {
        using var c = _fabrica.ClienteSinCookies();
        using var r = await c.PostAsJsonAsync("/api/cuentas/entrar", new { correo, contrasena });
        r.EnsureSuccessStatusCode();
        return r.Headers.GetValues("Set-Cookie").Single(x => x.StartsWith("cc_sesion=", StringComparison.Ordinal)).Split(';')[0];
    }

    private async Task PonerSalaConPartidaAsync(string cuentaId, string fase)
    {
        await using var db = await _fabrica.Services.GetRequiredService<IDbContextFactory<JuegoDbContext>>().CreateDbContextAsync();
        var sala = Guid.NewGuid().ToString("N");
        db.Salas.Add(new SalaFila
        {
            Id = sala,
            AnfitrionId = cuentaId,
            Nombre = "Sala",
            ArbitroHuella = Guid.NewGuid().ToString("N"),
            ArbitroCifrado = "x",
            PresentadorHuella = Guid.NewGuid().ToString("N"),
            PresentadorCifrado = "x",
        });
        db.Partidas.Add(new PartidaFila { Id = Guid.NewGuid().ToString("N"), SalaId = sala, ConfigJson = "{}", PreguntasJson = "[]", Fase = fase });
        await db.SaveChangesAsync();
    }

    // ---- Lista ----

    [Fact]
    public async Task Lista_con_buscador_por_nombre_y_correo_y_pagina()
    {
        var admin = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Admin, "luis@correo.com");
        await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Ninguno, "ana@correo.com");
        await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Ninguno, "beto@correo.com");
        await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Superadmin, "dueno@correo.com");

        using var todos = await EnviarAsync(HttpMethod.Get, "/api/admin/usuarios", admin);
        var j = await todos.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(HttpStatusCode.OK, todos.StatusCode);
        Assert.Equal(4, j.GetProperty("total").GetInt32());
        var yo = j.GetProperty("usuarios").EnumerateArray().Single(u => u.GetProperty("esYo").GetBoolean());
        Assert.Equal("luis@correo.com", yo.GetProperty("correo").GetString());
        Assert.Equal("superadmin", j.GetProperty("usuarios").EnumerateArray().Single(u => u.GetProperty("correo").GetString() == "dueno@correo.com").GetProperty("rol").GetString());

        using var porCorreo = await EnviarAsync(HttpMethod.Get, "/api/admin/usuarios?buscar=BETO@", admin);
        Assert.Equal(["beto@correo.com"], (await porCorreo.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("usuarios").EnumerateArray().Select(u => u.GetProperty("correo").GetString()));

        using var nada = await EnviarAsync(HttpMethod.Get, "/api/admin/usuarios?buscar=zzz", admin);
        var vacio = await nada.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(0, vacio.GetProperty("total").GetInt32());
        Assert.Empty(vacio.GetProperty("usuarios").EnumerateArray());

        using var comodin = await EnviarAsync(HttpMethod.Get, "/api/admin/usuarios?buscar=%25", admin);
        Assert.Equal(0, (await comodin.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("total").GetInt32());

        using var pagina2 = await EnviarAsync(HttpMethod.Get, "/api/admin/usuarios?tamano=3&pagina=2", admin);
        var p2 = await pagina2.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(1, p2.GetProperty("usuarios").GetArrayLength());
        Assert.Equal(4, p2.GetProperty("total").GetInt32());
    }

    [Fact]
    public async Task La_lista_dice_si_la_cuenta_tiene_una_partida_en_curso_pero_no_si_ya_termino()
    {
        var admin = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Admin, "luis@correo.com");
        await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Ninguno, "ana@correo.com");
        await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Ninguno, "beto@correo.com");
        await PonerSalaConPartidaAsync(await IdAsync("ana@correo.com"), nameof(Fase.Control));
        await PonerSalaConPartidaAsync(await IdAsync("beto@correo.com"), nameof(Fase.Terminada));

        using var r = await EnviarAsync(HttpMethod.Get, "/api/admin/usuarios", admin);

        var usuarios = (await r.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("usuarios").EnumerateArray().ToDictionary(u => u.GetProperty("correo").GetString()!, u => u.GetProperty("partidaEnCurso").GetBoolean());
        Assert.True(usuarios["ana@correo.com"]);
        Assert.False(usuarios["beto@correo.com"]);
        Assert.False(usuarios["luis@correo.com"]);
    }

    [Fact]
    public async Task Sin_sesion_es_401_y_sin_rol_es_403_en_cada_ruta_sin_filtrar_datos()
    {
        var sinRol = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Ninguno, "ana@correo.com");
        await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Admin, "luis@correo.com");
        var luis = await IdAsync("luis@correo.com");
        var rutas = new (HttpMethod Metodo, string Ruta, object? Cuerpo)[]
        {
            (HttpMethod.Get, "/api/admin/usuarios", null),
            (Patch, $"/api/admin/usuarios/{luis}", new { nombre = "X" }),
            (HttpMethod.Put, $"/api/admin/usuarios/{luis}/rol", new { rol = "ninguno", contrasenaActual = Clave }),
            (HttpMethod.Delete, $"/api/admin/usuarios/{luis}", new { contrasenaActual = Clave }),
            (HttpMethod.Post, $"/api/admin/usuarios/{luis}/correo", new { contrasenaActual = Clave, correoNuevo = "nuevo@correo.com" }),
            (HttpMethod.Post, $"/api/admin/usuarios/{luis}/correo/confirmar", new { contrasenaActual = Clave, codigo = "123456" }),
        };

        foreach (var (metodo, ruta, cuerpo) in rutas)
        {
            using var anonimo = await EnviarAsync(metodo, ruta, null, cuerpo);
            using var comoCuenta = await EnviarAsync(metodo, ruta, sinRol, cuerpo);
            Assert.Equal(HttpStatusCode.Unauthorized, anonimo.StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, comoCuenta.StatusCode);
            Assert.DoesNotContain("correo.com", await comoCuenta.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        }

        Assert.Equal(RolDeCuenta.Admin, (await CuentaAsync(luis))!.Rol);
        Assert.Empty(await AuditoriaAsync());
    }

    // ---- Roles ----

    [Fact]
    public async Task Un_admin_da_y_quita_el_rol_de_admin_a_otras_cuentas_incluso_a_otro_admin_y_queda_en_la_auditoria()
    {
        var luis = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Admin, "luis@correo.com");
        await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Ninguno, "ana@correo.com");
        await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Admin, "carmen@correo.com");
        var ana = await IdAsync("ana@correo.com");
        var carmen = await IdAsync("carmen@correo.com");

        using var da = await EnviarAsync(HttpMethod.Put, $"/api/admin/usuarios/{ana}/rol", luis, new { rol = "admin", contrasenaActual = Clave });
        using var quita = await EnviarAsync(HttpMethod.Put, $"/api/admin/usuarios/{carmen}/rol", luis, new { rol = "ninguno", contrasenaActual = Clave });

        Assert.Equal(HttpStatusCode.NoContent, da.StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, quita.StatusCode);
        Assert.Equal(RolDeCuenta.Admin, (await CuentaAsync(ana))!.Rol);
        Assert.Equal(RolDeCuenta.Ninguno, (await CuentaAsync(carmen))!.Rol);
        Assert.Equal([("dar-rol", "ana@correo.com", "luis@correo.com"), ("quitar-rol", "carmen@correo.com", "luis@correo.com")], await AuditoriaAsync());
    }

    [Fact]
    public async Task Quitar_el_rol_vale_en_la_siguiente_peticion_aunque_la_cookie_siga_viva()
    {
        var luis = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Admin, "luis@correo.com");
        var carmen = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Admin, "carmen@correo.com");
        using var antes = await EnviarAsync(HttpMethod.Get, "/api/admin/usuarios", carmen);

        using var quita = await EnviarAsync(HttpMethod.Put, $"/api/admin/usuarios/{await IdAsync("carmen@correo.com")}/rol", luis, new { rol = "ninguno", contrasenaActual = Clave });
        using var despues = await EnviarAsync(HttpMethod.Get, "/api/admin/usuarios", carmen);

        Assert.Equal(HttpStatusCode.OK, antes.StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, quita.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, despues.StatusCode); // quitarle el rol también cierra sus sesiones
    }

    [Fact]
    public async Task Nadie_administra_al_superadmin_en_ninguna_operacion()
    {
        var admin = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Admin, "luis@correo.com");
        await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Superadmin, "dueno@correo.com");
        var dueno = await IdAsync("dueno@correo.com");
        var rutas = new (HttpMethod Metodo, string Ruta, object Cuerpo)[]
        {
            (Patch, $"/api/admin/usuarios/{dueno}", new { nombre = "Otro" }),
            (HttpMethod.Put, $"/api/admin/usuarios/{dueno}/rol", new { rol = "ninguno", contrasenaActual = Clave }),
            (HttpMethod.Put, $"/api/admin/usuarios/{dueno}/rol", new { rol = "admin", contrasenaActual = Clave }),
            (HttpMethod.Delete, $"/api/admin/usuarios/{dueno}", new { contrasenaActual = Clave }),
            (HttpMethod.Post, $"/api/admin/usuarios/{dueno}/correo", new { contrasenaActual = Clave, correoNuevo = "nuevo@correo.com" }),
            (HttpMethod.Post, $"/api/admin/usuarios/{dueno}/correo/confirmar", new { contrasenaActual = Clave, codigo = "123456" }),
        };

        foreach (var (metodo, ruta, cuerpo) in rutas)
        {
            using var r = await EnviarAsync(metodo, ruta, admin, cuerpo);
            Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode);
        }

        var cuenta = (await CuentaAsync(dueno))!;
        Assert.Equal(RolDeCuenta.Superadmin, cuenta.Rol);
        Assert.Equal("Admin", cuenta.Nombre);
        Assert.Equal("dueno@correo.com", cuenta.Email);
        Assert.Empty(_correo.Enviados);
        Assert.Empty(await AuditoriaAsync());
    }

    [Fact]
    public async Task Ni_el_superadmin_ni_nadie_se_toca_a_si_mismo_desde_usuarios()
    {
        var dueno = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Superadmin, "dueno@correo.com");
        var luis = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Admin, "luis@correo.com");
        var idDueno = await IdAsync("dueno@correo.com");
        var idLuis = await IdAsync("luis@correo.com");

        using var superadmin = await EnviarAsync(HttpMethod.Delete, $"/api/admin/usuarios/{idDueno}", dueno, new { contrasenaActual = Clave });
        using var quitarmeRol = await EnviarAsync(HttpMethod.Put, $"/api/admin/usuarios/{idLuis}/rol", luis, new { rol = "ninguno", contrasenaActual = Clave });
        using var eliminarme = await EnviarAsync(HttpMethod.Delete, $"/api/admin/usuarios/{idLuis}", luis, new { contrasenaActual = Clave });

        Assert.Equal(HttpStatusCode.Forbidden, superadmin.StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, quitarmeRol.StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, eliminarme.StatusCode);
        Assert.Equal(RolDeCuenta.Admin, (await CuentaAsync(idLuis))!.Rol);
        Assert.NotNull(await CuentaAsync(idDueno));
    }

    [Fact]
    public async Task El_rol_solo_puede_ser_admin_o_ninguno_y_el_superadmin_no_se_crea_desde_aqui()
    {
        var luis = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Admin, "luis@correo.com");
        await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Ninguno, "ana@correo.com");
        var ana = await IdAsync("ana@correo.com");

        foreach (var rol in new[] { "superadmin", "root", "", null })
        {
            using var r = await EnviarAsync(HttpMethod.Put, $"/api/admin/usuarios/{ana}/rol", luis, new { rol, contrasenaActual = Clave });
            Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
        }

        Assert.Equal(RolDeCuenta.Ninguno, (await CuentaAsync(ana))!.Rol);
    }

    [Fact]
    public async Task Una_cuenta_que_no_existe_es_404()
    {
        var luis = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Admin, "luis@correo.com");

        using var r = await EnviarAsync(HttpMethod.Delete, "/api/admin/usuarios/no-existe", luis, new { contrasenaActual = Clave });

        Assert.Equal(HttpStatusCode.NotFound, r.StatusCode);
    }

    // ---- Contraseña de confirmación ----

    [Fact]
    public async Task Sin_la_contrasena_correcta_de_quien_actua_no_cambia_nada_en_ninguna_accion_sensible()
    {
        var luis = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Admin, "luis@correo.com");
        await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Ninguno, "ana@correo.com");
        var ana = await IdAsync("ana@correo.com");
        var acciones = new (HttpMethod Metodo, string Ruta, object Cuerpo)[]
        {
            (HttpMethod.Put, $"/api/admin/usuarios/{ana}/rol", new { rol = "admin", contrasenaActual = "Equivocada1" }),
            (HttpMethod.Put, $"/api/admin/usuarios/{ana}/rol", new { rol = "admin" }),
            (HttpMethod.Delete, $"/api/admin/usuarios/{ana}", new { contrasenaActual = "Equivocada1" }),
            (HttpMethod.Post, $"/api/admin/usuarios/{ana}/correo", new { contrasenaActual = "Equivocada1", correoNuevo = "nuevo@correo.com" }),
        };

        foreach (var (metodo, ruta, cuerpo) in acciones)
        {
            using var r = await EnviarAsync(metodo, ruta, luis, cuerpo);
            Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
            Assert.Equal("contrasena", (await r.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString());
        }

        Assert.Equal(RolDeCuenta.Ninguno, (await CuentaAsync(ana))!.Rol);
        Assert.NotNull(await CuentaAsync(ana));
        Assert.Empty(_correo.Enviados);
        Assert.Empty(await AuditoriaAsync());
    }

    [Fact]
    public async Task La_contrasena_de_confirmacion_es_la_de_quien_actua_no_la_del_objetivo()
    {
        var luis = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Admin, "luis@correo.com");
        await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Ninguno, "ana@correo.com");
        await using (var alcance = _fabrica.Services.CreateAsyncScope())
        {
            var usuarios = alcance.ServiceProvider.GetRequiredService<Microsoft.AspNetCore.Identity.UserManager<Cuenta>>();
            var cuenta = (await usuarios.FindByEmailAsync("ana@correo.com"))!;
            await usuarios.RemovePasswordAsync(cuenta);
            await usuarios.AddPasswordAsync(cuenta, "OtraClave123");
        }

        var ana = await IdAsync("ana@correo.com");
        using var conLaDelObjetivo = await EnviarAsync(HttpMethod.Put, $"/api/admin/usuarios/{ana}/rol", luis, new { rol = "admin", contrasenaActual = "OtraClave123" });
        using var conLaPropia = await EnviarAsync(HttpMethod.Put, $"/api/admin/usuarios/{ana}/rol", luis, new { rol = "admin", contrasenaActual = Clave });

        Assert.Equal(HttpStatusCode.BadRequest, conLaDelObjetivo.StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, conLaPropia.StatusCode);
    }

    [Fact]
    public async Task Adivinar_la_contrasena_se_frena_con_429_despues_de_cinco_fallos_incluso_con_la_buena()
    {
        var luis = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Admin, "luis@correo.com");
        await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Ninguno, "ana@correo.com");
        var ana = await IdAsync("ana@correo.com");

        for (var i = 0; i < 5; i++)
        {
            using var mala = await EnviarAsync(HttpMethod.Put, $"/api/admin/usuarios/{ana}/rol", luis, new { rol = "admin", contrasenaActual = "Equivocada" + i });
            Assert.Equal(HttpStatusCode.BadRequest, mala.StatusCode);
        }

        using var bloqueada = await EnviarAsync(HttpMethod.Put, $"/api/admin/usuarios/{ana}/rol", luis, new { rol = "admin", contrasenaActual = Clave });

        Assert.Equal(HttpStatusCode.TooManyRequests, bloqueada.StatusCode);
        Assert.Equal(RolDeCuenta.Ninguno, (await CuentaAsync(ana))!.Rol);
    }

    // ---- Editar nombre ----

    [Fact]
    public async Task Editar_el_nombre_de_otra_cuenta_lo_cambia_valida_el_largo_y_se_anota()
    {
        var luis = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Admin, "luis@correo.com");
        await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Ninguno, "ana@correo.com");
        var ana = await IdAsync("ana@correo.com");

        using var bien = await EnviarAsync(Patch, $"/api/admin/usuarios/{ana}", luis, new { nombre = "  Ana López " });
        using var vacio = await EnviarAsync(Patch, $"/api/admin/usuarios/{ana}", luis, new { nombre = "  " });
        using var largo = await EnviarAsync(Patch, $"/api/admin/usuarios/{ana}", luis, new { nombre = new string('x', 61) });

        Assert.Equal(HttpStatusCode.NoContent, bien.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, vacio.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, largo.StatusCode);
        Assert.Equal("Ana López", (await CuentaAsync(ana))!.Nombre);
        Assert.Equal([("editar-cuenta", "ana@correo.com", "luis@correo.com")], await AuditoriaAsync());
    }

    // ---- Eliminar ----

    [Fact]
    public async Task Eliminar_cierra_su_sala_corta_sus_conexiones_borra_la_cuenta_y_su_sesion_deja_de_valer()
    {
        var luis = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Admin, "luis@correo.com");
        var ana = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Ninguno, "ana@correo.com");
        await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Ninguno, "beto@correo.com");
        var idAna = await IdAsync("ana@correo.com");
        var idBeto = await IdAsync("beto@correo.com");
        using var abrir = await EnviarAsync(HttpMethod.Post, "/api/cuentas/sala", ana);
        abrir.EnsureSuccessStatusCode();
        var conexiones = _fabrica.Services.GetRequiredService<ConexionesDeSala>();
        var salas = _fabrica.Services.GetRequiredService<IRepositorioDeSalas>();
        var salaDeAna = (await salas.AbiertaDeAsync(idAna, CancellationToken.None))!.Id;
        var deAna = new ContextoFalso("c1", idAna);
        var delPresentadorDeAna = new ContextoFalso("c2", null);
        var deBeto = new ContextoFalso("c3", idBeto);
        var deAnaEnOtraSala = new ContextoFalso("c4", idAna);
        conexiones.Registrar(deAna, salaDeAna, Rol.Staff);
        conexiones.Registrar(delPresentadorDeAna, salaDeAna, Rol.Presentador);
        conexiones.Registrar(deBeto, "otra-sala", Rol.Staff);
        conexiones.Registrar(deAnaEnOtraSala, "otra-sala", Rol.Presentador);

        using var elimina = await EnviarAsync(HttpMethod.Delete, $"/api/admin/usuarios/{idAna}", luis, new { contrasenaActual = Clave });

        Assert.Equal(HttpStatusCode.NoContent, elimina.StatusCode);
        Assert.Null(await CuentaAsync(idAna));
        Assert.True(deAna.Abortada);
        Assert.True(delPresentadorDeAna.Abortada);
        Assert.True(deAnaEnOtraSala.Abortada);
        Assert.False(deBeto.Abortada);
        Assert.Null(await salas.AbiertaDeAsync(idAna, CancellationToken.None));
        using var yo = await EnviarAsync(HttpMethod.Get, "/api/cuentas/yo", ana);
        Assert.Equal(HttpStatusCode.Unauthorized, yo.StatusCode);
        using var entrar = await EnviarAsync(HttpMethod.Post, "/api/cuentas/entrar", null, new { correo = "ana@correo.com", contrasena = Clave });
        Assert.Equal(HttpStatusCode.Unauthorized, entrar.StatusCode);
        Assert.NotNull(await CuentaAsync(idBeto));
        Assert.Equal([("eliminar-cuenta", "ana@correo.com", "luis@correo.com")], await AuditoriaAsync());
    }

    [Fact]
    public async Task Eliminar_una_cuenta_con_partida_en_curso_lo_anota_y_un_admin_puede_eliminar_a_otro_admin()
    {
        var luis = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Admin, "luis@correo.com");
        await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Admin, "carmen@correo.com");
        var carmen = await IdAsync("carmen@correo.com");
        await PonerSalaConPartidaAsync(carmen, nameof(Fase.Robo));

        using var r = await EnviarAsync(HttpMethod.Delete, $"/api/admin/usuarios/{carmen}", luis, new { contrasenaActual = Clave });

        Assert.Equal(HttpStatusCode.NoContent, r.StatusCode);
        Assert.Null(await CuentaAsync(carmen));
        await using var db = await _fabrica.Services.GetRequiredService<IDbContextFactory<JuegoDbContext>>().CreateDbContextAsync();
        Assert.Equal("con partida en curso", (await db.Auditoria.SingleAsync()).Detalle);
    }

    // ---- Eliminar mi cuenta (R-ADM-28) ----

    [Fact]
    public async Task Eliminar_mi_cuenta_borra_la_cuenta_cierra_la_sala_corta_las_conexiones_y_cierra_la_sesion_sin_dejar_auditoria()
    {
        var ana = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Ninguno, "ana@correo.com");
        await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Ninguno, "beto@correo.com");
        var idAna = await IdAsync("ana@correo.com");
        var idBeto = await IdAsync("beto@correo.com");
        using var abrir = await EnviarAsync(HttpMethod.Post, "/api/cuentas/sala", ana);
        abrir.EnsureSuccessStatusCode();
        var salas = _fabrica.Services.GetRequiredService<IRepositorioDeSalas>();
        var salaDeAna = (await salas.AbiertaDeAsync(idAna, CancellationToken.None))!.Id;
        var conexiones = _fabrica.Services.GetRequiredService<ConexionesDeSala>();
        var deAna = new ContextoFalso("c1", idAna);
        var deBeto = new ContextoFalso("c2", idBeto);
        conexiones.Registrar(deAna, salaDeAna, Rol.Staff);
        conexiones.Registrar(deBeto, "otra-sala", Rol.Staff);

        using var elimina = await EnviarAsync(HttpMethod.Delete, "/api/cuentas/yo", ana, new { contrasenaActual = Clave });

        Assert.Equal(HttpStatusCode.NoContent, elimina.StatusCode);
        Assert.Contains(elimina.Headers.GetValues("Set-Cookie"), c => c.StartsWith("cc_cuenta=;", StringComparison.Ordinal) || c.Contains("expires=Thu, 01 Jan 1970", StringComparison.Ordinal));
        Assert.Null(await CuentaAsync(idAna));
        Assert.True(deAna.Abortada);
        Assert.False(deBeto.Abortada);
        Assert.Null(await salas.AbiertaDeAsync(idAna, CancellationToken.None));
        using var yo = await EnviarAsync(HttpMethod.Get, "/api/cuentas/yo", ana);
        Assert.Equal(HttpStatusCode.Unauthorized, yo.StatusCode);
        using var entrar = await EnviarAsync(HttpMethod.Post, "/api/cuentas/entrar", null, new { correo = "ana@correo.com", contrasena = Clave });
        Assert.Equal(HttpStatusCode.Unauthorized, entrar.StatusCode);
        Assert.NotNull(await CuentaAsync(idBeto));
        Assert.Empty(await AuditoriaAsync());
    }

    [Fact]
    public async Task Eliminar_mi_cuenta_con_la_contrasena_equivocada_no_borra_nada()
    {
        var ana = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Ninguno, "ana@correo.com");
        var idAna = await IdAsync("ana@correo.com");

        using var mal = await EnviarAsync(HttpMethod.Delete, "/api/cuentas/yo", ana, new { contrasenaActual = "Otra12345" });
        using var vacia = await EnviarAsync(HttpMethod.Delete, "/api/cuentas/yo", ana, new { contrasenaActual = "" });

        Assert.Equal(HttpStatusCode.BadRequest, mal.StatusCode);
        Assert.Equal("contrasena", (await mal.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString());
        Assert.Equal(HttpStatusCode.BadRequest, vacia.StatusCode);
        Assert.NotNull(await CuentaAsync(idAna));
    }

    [Fact]
    public async Task Eliminar_mi_cuenta_sin_sesion_da_401()
    {
        using var r = await EnviarAsync(HttpMethod.Delete, "/api/cuentas/yo", null, new { contrasenaActual = Clave });

        Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode);
    }

    [Fact]
    public async Task El_superadmin_no_puede_eliminar_su_cuenta()
    {
        var yo = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Superadmin, "gil@correo.com");
        var id = await IdAsync("gil@correo.com");

        using var r = await EnviarAsync(HttpMethod.Delete, "/api/cuentas/yo", yo, new { contrasenaActual = Clave });

        Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode);
        Assert.Equal("superadmin", (await r.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString());
        Assert.NotNull(await CuentaAsync(id));
    }

    [Fact]
    public async Task Un_admin_que_elimina_su_cuenta_deja_auditoria_con_su_correo_y_si_tenia_partida_en_curso()
    {
        var luis = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Admin, "luis@correo.com");
        var id = await IdAsync("luis@correo.com");
        await PonerSalaConPartidaAsync(id, nameof(Fase.Robo));

        using var r = await EnviarAsync(HttpMethod.Delete, "/api/cuentas/yo", luis, new { contrasenaActual = Clave });

        Assert.Equal(HttpStatusCode.NoContent, r.StatusCode);
        Assert.Null(await CuentaAsync(id));
        await using var db = await _fabrica.Services.GetRequiredService<IDbContextFactory<JuegoDbContext>>().CreateDbContextAsync();
        var fila = await db.Auditoria.SingleAsync();
        Assert.Equal(("eliminar-cuenta-propia", "luis@correo.com", "con partida en curso"), (fila.Accion, fila.Objetivo, fila.Detalle));
    }

    // ---- Cambiar correo de otra cuenta ----

    [Fact]
    public async Task Cambiar_el_correo_manda_el_codigo_al_correo_nuevo_y_solo_vale_al_confirmarlo()
    {
        var luis = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Admin, "luis@correo.com");
        var ana = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Ninguno, "ana@correo.com");
        var idAna = await IdAsync("ana@correo.com");

        using var pide = await EnviarAsync(HttpMethod.Post, $"/api/admin/usuarios/{idAna}/correo", luis, new { contrasenaActual = Clave, correoNuevo = "Ana.Nueva@correo.com " });

        Assert.Equal(HttpStatusCode.Accepted, pide.StatusCode);
        Assert.Equal(["ana.nueva@correo.com"], _correo.Enviados.Select(e => e.Para));
        Assert.Equal("ana@correo.com", (await CuentaAsync(idAna))!.Email);

        using var mal = await EnviarAsync(HttpMethod.Post, $"/api/admin/usuarios/{idAna}/correo/confirmar", luis, new { contrasenaActual = Clave, codigo = "000000" });
        Assert.Equal(HttpStatusCode.BadRequest, mal.StatusCode);
        Assert.Equal("ana@correo.com", (await CuentaAsync(idAna))!.Email);

        using var bien = await EnviarAsync(HttpMethod.Post, $"/api/admin/usuarios/{idAna}/correo/confirmar", luis, new { contrasenaActual = Clave, codigo = _correo.UltimoCodigo("ana.nueva@correo.com") });

        Assert.Equal(HttpStatusCode.OK, bien.StatusCode);
        Assert.Equal("ana.nueva@correo.com", (await CuentaAsync(idAna))!.Email);
        Assert.Equal("ana.nueva@correo.com", (await CuentaAsync(idAna))!.UserName);
        using var viejo = await EnviarAsync(HttpMethod.Post, "/api/cuentas/entrar", null, new { correo = "ana@correo.com", contrasena = Clave });
        using var nuevo = await EnviarAsync(HttpMethod.Post, "/api/cuentas/entrar", null, new { correo = "ana.nueva@correo.com", contrasena = Clave });
        using var sesionVieja = await EnviarAsync(HttpMethod.Get, "/api/cuentas/yo", ana);
        Assert.Equal(HttpStatusCode.Unauthorized, viejo.StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, nuevo.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, sesionVieja.StatusCode);
        Assert.Equal([("cambiar-correo", "ana@correo.com", "luis@correo.com")], await AuditoriaAsync());
    }

    [Fact]
    public async Task Un_codigo_con_mas_de_cinco_fallos_previos_ya_no_sirve_ni_el_bueno()
    {
        var luis = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Admin, "luis@correo.com");
        await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Ninguno, "ana@correo.com");
        var ana = await IdAsync("ana@correo.com");
        (await EnviarAsync(HttpMethod.Post, $"/api/admin/usuarios/{ana}/correo", luis, new { contrasenaActual = Clave, correoNuevo = "nuevo@correo.com" })).Dispose();
        var bueno = _correo.UltimoCodigo("nuevo@correo.com");
        var malo = bueno == "000000" ? "111111" : "000000";

        for (var i = 0; i < 5; i++)
        {
            using var r = await EnviarAsync(HttpMethod.Post, $"/api/admin/usuarios/{ana}/correo/confirmar", luis, new { contrasenaActual = Clave, codigo = malo });
            Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
        }

        using var conElBueno = await EnviarAsync(HttpMethod.Post, $"/api/admin/usuarios/{ana}/correo/confirmar", luis, new { contrasenaActual = Clave, codigo = bueno });

        Assert.Equal(HttpStatusCode.BadRequest, conElBueno.StatusCode);
        Assert.Equal("ana@correo.com", (await CuentaAsync(ana))!.Email);
    }

    [Fact]
    public async Task Si_el_correo_nuevo_ya_tiene_cuenta_el_admin_lo_sabe_y_no_se_manda_ni_se_cambia_nada()
    {
        var luis = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Admin, "luis@correo.com");
        await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Ninguno, "ana@correo.com");
        var ana = await IdAsync("ana@correo.com");

        using var enUso = await EnviarAsync(HttpMethod.Post, $"/api/admin/usuarios/{ana}/correo", luis, new { contrasenaActual = Clave, correoNuevo = "LUIS@correo.com" });
        using var invalido = await EnviarAsync(HttpMethod.Post, $"/api/admin/usuarios/{ana}/correo", luis, new { contrasenaActual = Clave, correoNuevo = "no-es-correo" });

        Assert.Equal(HttpStatusCode.Conflict, enUso.StatusCode);
        Assert.Equal("correo-en-uso", (await enUso.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString());
        Assert.Equal(HttpStatusCode.BadRequest, invalido.StatusCode);
        Assert.Empty(_correo.Enviados);
    }

    // ---- Mi cuenta ----

    [Fact]
    public async Task Mi_cuenta_sin_sesion_es_401()
    {
        var rutas = new (HttpMethod Metodo, string Ruta, object Cuerpo)[]
        {
            (Patch, "/api/cuentas/yo", new { nombre = "X" }),
            (HttpMethod.Post, "/api/cuentas/yo/contrasena", new { contrasenaActual = Clave, nueva = "Nueva12345" }),
            (HttpMethod.Post, "/api/cuentas/yo/correo", new { contrasenaActual = Clave, correoNuevo = "x@correo.com" }),
            (HttpMethod.Post, "/api/cuentas/yo/correo/confirmar", new { contrasenaActual = Clave, codigo = "123456" }),
        };

        foreach (var (metodo, ruta, cuerpo) in rutas)
        {
            using var r = await EnviarAsync(metodo, ruta, null, cuerpo);
            Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode);
        }
    }

    [Fact]
    public async Task Cambiar_mi_nombre_y_mi_contrasena_conserva_mi_sesion_y_cierra_las_otras()
    {
        var ana = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Admin, "ana@correo.com");
        var otroCelular = await EntrarAsync("ana@correo.com");

        using var nombre = await EnviarAsync(Patch, "/api/cuentas/yo", ana, new { nombre = "Ana Pérez" });
        using var actualMala = await EnviarAsync(HttpMethod.Post, "/api/cuentas/yo/contrasena", ana, new { contrasenaActual = "Equivocada1", nueva = "Nueva12345" });
        using var debil = await EnviarAsync(HttpMethod.Post, "/api/cuentas/yo/contrasena", ana, new { contrasenaActual = Clave, nueva = "corta" });
        using var igual = await EnviarAsync(HttpMethod.Post, "/api/cuentas/yo/contrasena", ana, new { contrasenaActual = Clave, nueva = Clave });
        using var bien = await EnviarAsync(HttpMethod.Post, "/api/cuentas/yo/contrasena", ana, new { contrasenaActual = Clave, nueva = "Nueva12345" });

        Assert.Equal(HttpStatusCode.NoContent, nombre.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, actualMala.StatusCode);
        Assert.Equal("contrasena", (await actualMala.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString());
        Assert.Equal(HttpStatusCode.BadRequest, debil.StatusCode);
        Assert.Equal("nueva", (await debil.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString());
        Assert.Equal(HttpStatusCode.BadRequest, igual.StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, bien.StatusCode);
        var renovada = bien.Headers.GetValues("Set-Cookie").Single(c => c.StartsWith("cc_sesion=", StringComparison.Ordinal)).Split(';')[0];
        using var conLaRenovada = await EnviarAsync(HttpMethod.Get, "/api/cuentas/yo", renovada);
        using var conLaOtra = await EnviarAsync(HttpMethod.Get, "/api/cuentas/yo", otroCelular);
        using var viejaClave = await EnviarAsync(HttpMethod.Post, "/api/cuentas/entrar", null, new { correo = "ana@correo.com", contrasena = Clave });
        using var nuevaClave = await EnviarAsync(HttpMethod.Post, "/api/cuentas/entrar", null, new { correo = "ana@correo.com", contrasena = "Nueva12345" });
        Assert.Equal(HttpStatusCode.OK, conLaRenovada.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, conLaOtra.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, viejaClave.StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, nuevaClave.StatusCode);
        Assert.Equal("Ana Pérez", (await CuentaAsync(await IdAsync("ana@correo.com")))!.Nombre);
        Assert.Equal(["cambiar-contrasena"], (await AuditoriaAsync()).Select(a => a.Accion));
    }

    [Fact]
    public async Task Cambiar_mi_correo_manda_el_codigo_al_nuevo_y_el_superadmin_tambien_puede()
    {
        var dueno = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Superadmin, "dueno@correo.com");
        var idDueno = await IdAsync("dueno@correo.com");

        using var mala = await EnviarAsync(HttpMethod.Post, "/api/cuentas/yo/correo", dueno, new { contrasenaActual = "Equivocada1", correoNuevo = "nuevo@correo.com" });
        using var pide = await EnviarAsync(HttpMethod.Post, "/api/cuentas/yo/correo", dueno, new { contrasenaActual = Clave, correoNuevo = "nuevo@correo.com" });
        using var confirma = await EnviarAsync(HttpMethod.Post, "/api/cuentas/yo/correo/confirmar", dueno, new { contrasenaActual = Clave, codigo = _correo.UltimoCodigo("nuevo@correo.com") });

        Assert.Equal(HttpStatusCode.BadRequest, mala.StatusCode);
        Assert.Equal(HttpStatusCode.Accepted, pide.StatusCode);
        Assert.Equal(HttpStatusCode.OK, confirma.StatusCode);
        var cuenta = (await CuentaAsync(idDueno))!;
        Assert.Equal("nuevo@correo.com", cuenta.Email);
        Assert.Equal(RolDeCuenta.Superadmin, cuenta.Rol);
        using var sigue = await EnviarAsync(HttpMethod.Get, "/api/cuentas/yo", dueno);
        Assert.Equal(HttpStatusCode.OK, sigue.StatusCode); // su propia sesión sigue valiendo
        Assert.Equal([("cambiar-correo", "dueno@correo.com", "nuevo@correo.com")], await AuditoriaAsync());
    }

    [Fact]
    public async Task Mi_cuenta_no_revela_si_el_correo_nuevo_ya_tiene_cuenta_solo_no_manda_nada()
    {
        var ana = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Ninguno, "ana@correo.com");
        await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Ninguno, "beto@correo.com");

        using var enUso = await EnviarAsync(HttpMethod.Post, "/api/cuentas/yo/correo", ana, new { contrasenaActual = Clave, correoNuevo = "beto@correo.com" });
        using var libre = await EnviarAsync(HttpMethod.Post, "/api/cuentas/yo/correo", ana, new { contrasenaActual = Clave, correoNuevo = "libre@correo.com" });

        Assert.Equal(HttpStatusCode.Accepted, enUso.StatusCode);
        Assert.Equal(libre.StatusCode, enUso.StatusCode);
        Assert.Equal(await libre.Content.ReadAsStringAsync(), await enUso.Content.ReadAsStringAsync());
        Assert.Equal(["libre@correo.com"], _correo.Enviados.Select(e => e.Para));
        Assert.Empty(await AuditoriaAsync()); // una cuenta sin rol no es administración
    }

    [Fact]
    public async Task Quien_cambia_su_correo_a_uno_que_otro_ocupo_mientras_tanto_no_lo_logra()
    {
        var ana = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Ninguno, "ana@correo.com");
        (await EnviarAsync(HttpMethod.Post, "/api/cuentas/yo/correo", ana, new { contrasenaActual = Clave, correoNuevo = "libre@correo.com" })).Dispose();
        var codigo = _correo.UltimoCodigo("libre@correo.com");
        await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Ninguno, "libre@correo.com");

        using var r = await EnviarAsync(HttpMethod.Post, "/api/cuentas/yo/correo/confirmar", ana, new { contrasenaActual = Clave, codigo });

        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
        Assert.Equal("ana@correo.com", (await CuentaAsync(await IdAsync("ana@correo.com")))!.Email);
    }

    [Fact]
    public async Task Las_respuestas_no_traen_la_contrasena_ni_su_huella()
    {
        var luis = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Admin, "luis@correo.com");
        await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Ninguno, "ana@correo.com");

        using var lista = await EnviarAsync(HttpMethod.Get, "/api/admin/usuarios", luis);
        using var yo = await EnviarAsync(HttpMethod.Get, "/api/cuentas/yo", luis);

        var texto = await lista.Content.ReadAsStringAsync() + await yo.Content.ReadAsStringAsync();
        Assert.DoesNotContain(Clave, texto, StringComparison.Ordinal);
        Assert.DoesNotContain("hash", texto, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("stamp", texto, StringComparison.OrdinalIgnoreCase);
    }

    private sealed class ContextoFalso : HubCallerContext
    {
        private readonly ClaimsPrincipal _usuario;

        public ContextoFalso(string conexionId, string? cuentaId)
        {
            ConnectionId = conexionId;
            _usuario = new ClaimsPrincipal(new ClaimsIdentity(cuentaId is null ? [] : [new Claim(EndpointsDeCuentas.ClaimCuenta, cuentaId)], "prueba"));
        }

        public bool Abortada { get; private set; }

        public override string ConnectionId { get; }

        public override string? UserIdentifier => null;

        public override ClaimsPrincipal? User => _usuario;

        public override IDictionary<object, object?> Items { get; } = new Dictionary<object, object?>();

        public override IFeatureCollection Features { get; } = new FeatureCollection();

        public override CancellationToken ConnectionAborted => CancellationToken.None;

        public override void Abort() => Abortada = true;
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
