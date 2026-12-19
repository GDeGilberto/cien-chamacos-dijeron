using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CienChamacos.Api.Salas;
using CienChamacos.Application;
using CienChamacos.Domain;
using CienChamacos.Infrastructure.Persistencia;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace CienChamacos.Api.Tests;

/// <summary>R-ADM-20..25: sesiones activas. Ver las salas en línea, mirar como espectador, tomar el control, cambiar códigos, desconectar,
/// terminar la partida y cerrar la sala. Lo importante son las negativas: sin sesión, sin rol, invitado con código y PIN no pasan.</summary>
public sealed partial class SesionesActivasTests : IAsyncLifetime, IDisposable
{
    private const string Clave = "Clave12345";

    private readonly FabricaDeJuego _fabrica = new() { UsarMotorReal = true };
    private string _salaId = "";
    private string _codigoArbitro = "";
    private string _codigoPresentador = "";
    private string _cookieDueno = "";
    private string _cookieAdmin = "";
    private string _cookieSinRol = "";
    private string _cookiePin = "";
    private string _cookieInvitado = "";
    private string _partida = "";

    public async Task InitializeAsync()
    {
        var cuentaDueno = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Ninguno, "ana@correo.com");
        using var c = _fabrica.ClienteSinCookies();
        using var entra = await Enviar(c, HttpMethod.Post, "/api/cuentas/sala/entrar", cuentaDueno, null);
        entra.EnsureSuccessStatusCode();
        _cookieDueno = entra.Headers.GetValues("Set-Cookie").Single().Split(';')[0];
        var codigos = await entra.Content.ReadFromJsonAsync<JsonElement>();
        _codigoArbitro = codigos.GetProperty("arbitro").GetString()!;
        _codigoPresentador = codigos.GetProperty("presentador").GetString()!;
        _cookieAdmin = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Admin, "luis@correo.com");
        _cookieSinRol = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Ninguno, "beto@correo.com");
        _cookiePin = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        _cookieInvitado = await CookieDeCodigoAsync(_codigoArbitro);
        _partida = await _fabrica.CrearPartidaAsync(_cookieDueno);
        _salaId = (await Servicio<ServicioDeSalas>().AbiertasAsync(default)).Single().Id;
    }

    public Task DisposeAsync() => Task.CompletedTask;

    public void Dispose()
    {
        _fabrica.Dispose();
        _fabrica.BorrarCarpeta();
    }

    private T Servicio<T>() where T : notnull => _fabrica.Services.GetRequiredService<T>();

    private async Task<string> CookieDeCodigoAsync(string codigo)
    {
        using var c = _fabrica.ClienteSinCookies();
        using var r = await c.PostAsJsonAsync("/api/sesion/codigo", new { codigo });
        r.EnsureSuccessStatusCode();
        return r.Headers.GetValues("Set-Cookie").Single(h => h.StartsWith("cc_sesion=", StringComparison.Ordinal)).Split(';')[0];
    }

    private async Task<Pantalla> ArbitroDelDuenoAsync()
    {
        var p = await _fabrica.ConectarAsync(_cookieDueno, "dueno-uno-aaaaaa");
        await p.UnirseAsync(_partida, Rol.Staff);
        return p;
    }

    private async Task QuitarRolAsync(string correo)
    {
        await using var alcance = _fabrica.Services.CreateAsyncScope();
        var usuarios = alcance.ServiceProvider.GetRequiredService<UserManager<Cuenta>>();
        var cuenta = (await usuarios.FindByEmailAsync(correo))!;
        cuenta.Rol = RolDeCuenta.Ninguno;
        await usuarios.UpdateAsync(cuenta);
    }

    private async Task<string?> IdDeAsync(string correo)
    {
        await using var alcance = _fabrica.Services.CreateAsyncScope();
        return (await alcance.ServiceProvider.GetRequiredService<UserManager<Cuenta>>().FindByEmailAsync(correo))?.Id;
    }

    private async Task<List<(string Accion, string? Objetivo, string? Detalle)>> AuditoriaAsync()
    {
        await using var db = await _fabrica.Services.GetRequiredService<IDbContextFactory<JuegoDbContext>>().CreateDbContextAsync();
        return [.. (await db.Auditoria.AsNoTracking().OrderBy(a => a.Id).ToListAsync()).Select(a => (a.Accion, a.Objetivo, a.Detalle))];
    }

    private async Task<HttpResponseMessage> PedirAsync(HttpMethod metodo, string ruta, string? cookie, object? cuerpo = null)
    {
        using var c = _fabrica.ClienteSinCookies();
        return await Enviar(c, metodo, ruta, cookie, cuerpo);
    }

    private static async Task<HttpResponseMessage> Enviar(HttpClient c, HttpMethod metodo, string url, string? cookie, object? cuerpo)
    {
        using var m = new HttpRequestMessage(metodo, url);
        if (metodo != HttpMethod.Get)
        {
            m.Content = JsonContent.Create(cuerpo ?? new { });
        }

        if (cookie is not null)
        {
            m.Headers.Add("Cookie", cookie);
        }

        return await c.SendAsync(m);
    }

    private static async Task EsperarAsync(Func<bool> condicion)
    {
        var limite = DateTime.UtcNow.AddSeconds(10);
        while (!condicion())
        {
            Assert.True(DateTime.UtcNow < limite, "No pasó a tiempo");
            await Task.Delay(25);
        }
    }

    private async Task<string> LoguearAsync(string correo, string clave = Clave)
    {
        using var c = _fabrica.ClienteSinCookies();
        using var r = await c.PostAsJsonAsync("/api/cuentas/entrar", new { correo, contrasena = clave });
        r.EnsureSuccessStatusCode();
        return r.Headers.GetValues("Set-Cookie").Single(h => h.StartsWith("cc_sesion=", StringComparison.Ordinal)).Split(';')[0];
    }

    /// <summary>Entra a la sala propia de la cuenta (la crea si no existe) y devuelve la cookie de árbitro.</summary>
    private async Task<string> CookieDeSuSalaAsync(string correo)
    {
        using var r = await PedirAsync(HttpMethod.Post, "/api/cuentas/sala/entrar", await LoguearAsync(correo));
        r.EnsureSuccessStatusCode();
        return r.Headers.GetValues("Set-Cookie").Single().Split(';')[0];
    }

    // ---------- Seguridad: quién llega a las rutas ----------

    public static TheoryData<string, string> Rutas => new()
    {
        { "GET", "/api/admin/sesiones" },
        { "GET", "/api/admin/sesiones/x" },
        { "POST", "/api/admin/sesiones/x/tomar" },
        { "POST", "/api/admin/sesiones/x/cambiar-codigos" },
        { "POST", "/api/admin/sesiones/x/desconectar" },
        { "POST", "/api/admin/sesiones/x/terminar-partida" },
        { "POST", "/api/admin/sesiones/x/cerrar" },
    };

    [Theory]
    [MemberData(nameof(Rutas))]
    public async Task Sin_sesion_es_401(string metodo, string ruta)
    {
        using var r = await PedirAsync(new HttpMethod(metodo), ruta, null);

        Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode);
    }

    [Theory]
    [MemberData(nameof(Rutas))]
    public async Task Una_cuenta_sin_rol_es_403(string metodo, string ruta)
    {
        using var r = await PedirAsync(new HttpMethod(metodo), ruta, _cookieSinRol);

        Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode);
    }

    [Theory]
    [MemberData(nameof(Rutas))]
    public async Task El_dueno_de_una_sala_sin_rol_tampoco_pasa_aunque_su_cookie_es_de_arbitro(string metodo, string ruta)
    {
        using var r = await PedirAsync(new HttpMethod(metodo), ruta, _cookieDueno);

        Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode);
    }

    [Theory]
    [MemberData(nameof(Rutas))]
    public async Task Un_invitado_con_codigo_y_el_PIN_de_casa_son_403(string metodo, string ruta)
    {
        using var delInvitado = await PedirAsync(new HttpMethod(metodo), ruta, _cookieInvitado);
        using var delPin = await PedirAsync(new HttpMethod(metodo), ruta, _cookiePin);

        Assert.Equal(HttpStatusCode.Forbidden, delInvitado.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, delPin.StatusCode);
    }

    [Fact]
    public async Task Quitar_el_rol_vale_desde_la_siguiente_peticion()
    {
        using var antes = await PedirAsync(HttpMethod.Get, "/api/admin/sesiones", _cookieAdmin);
        await QuitarRolAsync("luis@correo.com");
        using var despues = await PedirAsync(HttpMethod.Get, "/api/admin/sesiones", _cookieAdmin);

        Assert.Equal(HttpStatusCode.OK, antes.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, despues.StatusCode);
    }

    // ---------- Lista y detalle ----------

    [Fact]
    public async Task Una_sala_sin_nadie_conectado_no_sale_en_la_lista()
    {
        Assert.Empty(await ListarAsync(""));
    }

    [Fact]
    public async Task La_lista_trae_las_salas_en_linea_sin_codigos_y_el_buscador_filtra_por_sala_o_dueno()
    {
        await using var arbitro = await ArbitroDelDuenoAsync();

        using var r = await PedirAsync(HttpMethod.Get, "/api/admin/sesiones", _cookieAdmin);
        var texto = await r.Content.ReadAsStringAsync();
        var salas = JsonDocument.Parse(texto).RootElement.GetProperty("salas").EnumerateArray().ToList();

        Assert.Single(salas);
        Assert.Equal(_salaId, salas[0].GetProperty("id").GetString());
        Assert.Equal("ana@correo.com", salas[0].GetProperty("dueno").GetProperty("correo").GetString());
        Assert.True(salas[0].GetProperty("arbitro").GetBoolean());
        Assert.False(salas[0].GetProperty("presentador").GetBoolean());
        Assert.False(salas[0].GetProperty("tuya").GetBoolean());
        Assert.Equal(_partida, salas[0].GetProperty("partida").GetProperty("id").GetString());
        Assert.Equal("Los Tamaleros", salas[0].GetProperty("partida").GetProperty("a").GetProperty("nombre").GetString());
        Assert.DoesNotContain(_codigoArbitro, texto, StringComparison.Ordinal);
        Assert.DoesNotContain(_codigoPresentador, texto, StringComparison.Ordinal);
        Assert.Single(await ListarAsync("?buscar=ANA@"));
        Assert.Single(await ListarAsync("?buscar=juego de"));
        Assert.Empty(await ListarAsync("?buscar=zzz"));
    }

    private async Task<List<JsonElement>> ListarAsync(string consulta)
    {
        using var r = await PedirAsync(HttpMethod.Get, "/api/admin/sesiones" + consulta, _cookieAdmin);
        r.EnsureSuccessStatusCode();
        return [.. (await r.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("salas").EnumerateArray()];
    }

    [Fact]
    public async Task Tu_sala_sale_primero()
    {
        var cookieLuis = await CookieDeSuSalaAsync("luis@correo.com");
        var partidaLuis = await _fabrica.CrearPartidaAsync(cookieLuis);
        await using var ana = await ArbitroDelDuenoAsync();
        await using var luis = await _fabrica.ConectarAsync(cookieLuis, "luis-uno-aaaaaaa");
        await luis.UnirseAsync(partidaLuis, Rol.Staff);

        var salas = await ListarAsync("");

        Assert.Equal(2, salas.Count);
        Assert.True(salas[0].GetProperty("tuya").GetBoolean());
        Assert.False(salas[1].GetProperty("tuya").GetBoolean());
    }

    [Fact]
    public async Task El_detalle_dice_quien_esta_conectado_y_desde_cuando()
    {
        await using var arbitro = await ArbitroDelDuenoAsync();
        var cookiePresentador = await CookieDeCodigoAsync(_codigoPresentador);
        await using var presentador = await _fabrica.ConectarAsync(cookiePresentador, "presen-uno-aaaaa");
        await presentador.UnirseAsync(_partida, Rol.Presentador);

        using var r = await PedirAsync(HttpMethod.Get, $"/api/admin/sesiones/{_salaId}", _cookieAdmin);
        var d = await r.Content.ReadFromJsonAsync<JsonElement>();

        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        Assert.Equal(_partida, d.GetProperty("partidaActiva").GetString());
        Assert.Equal("Preparando", d.GetProperty("partida").GetProperty("fase").GetString());
        var conexiones = d.GetProperty("conexiones").EnumerateArray().ToList();
        Assert.Equal(["arbitro", "presentador"], conexiones.Select(x => x.GetProperty("rol").GetString()));
        Assert.Equal("Admin", conexiones[0].GetProperty("cuenta").GetString());
        Assert.Equal(JsonValueKind.Null, conexiones[1].GetProperty("cuenta").ValueKind);
        Assert.Equal(JsonValueKind.String, conexiones[0].GetProperty("desde").ValueKind);
    }

    [Fact]
    public async Task Una_sala_que_no_existe_o_ya_cerro_es_404()
    {
        using var noExiste = await PedirAsync(HttpMethod.Get, "/api/admin/sesiones/nada", _cookieAdmin);
        using var cerrar = await PedirAsync(HttpMethod.Post, $"/api/admin/sesiones/{_salaId}/cerrar", _cookieAdmin, new { contrasena = Clave });
        using var cerrada = await PedirAsync(HttpMethod.Get, $"/api/admin/sesiones/{_salaId}", _cookieAdmin);

        Assert.Equal(HttpStatusCode.NotFound, noExiste.StatusCode);
        Assert.Equal(HttpStatusCode.OK, cerrar.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, cerrada.StatusCode);
    }

    // ---------- Espectador ----------

    [Fact]
    public async Task El_espectador_ve_las_tres_vistas_y_no_cuenta_como_conexion_de_la_sala()
    {
        await using var arbitro = await ArbitroDelDuenoAsync();
        await using var espectador = await _fabrica.ConectarAsync(_cookieAdmin, "esp-uno-aaaaaaaa");

        var r = await espectador.EspiarAsync(_salaId);

        Assert.Equal(_partida, r.GetProperty("partidaId").GetString());
        Assert.Equal("Tablero", r.GetProperty("tablero").GetProperty("tipo").GetString());
        Assert.Equal("Staff", r.GetProperty("staff").GetProperty("tipo").GetString());
        Assert.Equal("Presentador", r.GetProperty("presentador").GetProperty("tipo").GetString());
        Assert.Single(Servicio<ConexionesDeSala>().DeSala(_salaId));
        Assert.Equal(1, Servicio<ConexionesDeSala>().EspectadoresDe(_salaId));
        using var detalle = await PedirAsync(HttpMethod.Get, $"/api/admin/sesiones/{_salaId}", _cookieAdmin);
        Assert.Equal(1, (await detalle.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("espectadores").GetInt32());
        Assert.Contains(("espiar", _salaId, null), await AuditoriaAsync());
    }

    [Fact]
    public async Task El_espectador_recibe_las_vistas_nuevas_cuando_el_arbitro_actua()
    {
        await using var arbitro = await ArbitroDelDuenoAsync();
        await using var espectador = await _fabrica.ConectarAsync(_cookieAdmin, "esp-uno-aaaaaaaa");
        await espectador.EspiarAsync(_salaId);

        var turno = (await Servicio<IServicioDePartidas>().EstadoAsync(_partida, default))!.TurnoId;

        var resultado = await arbitro.EnviarAsync("EmpezarPartida", turnoId: turno);

        Assert.True(resultado.GetProperty("aceptado").GetBoolean(), resultado.GetRawText());
        var vista = await espectador.EsperarVistaAsync(v => v.GetProperty("tipo").GetString() == "Staff");
        Assert.Equal(_partida, vista.GetProperty("payload").GetProperty("comun").GetProperty("partidaId").GetString());
    }

    [Fact]
    public async Task El_espectador_no_puede_mandar_comandos_ni_unirse()
    {
        await using var espectador = await _fabrica.ConectarAsync(_cookieAdmin, "esp-uno-aaaaaaaa");
        await espectador.EspiarAsync(_salaId);

        var comando = await espectador.EnviarAsync("EmpezarPartida");
        var unirse = await Assert.ThrowsAsync<HubException>(() => espectador.UnirseAsync(_partida, Rol.Staff));

        Assert.False(comando.GetProperty("aceptado").GetBoolean());
        Assert.Contains("NoPermitido", unirse.Message);
        var estado = await Servicio<IServicioDePartidas>().EstadoAsync(_partida, default);
        Assert.Equal(Fase.Preparando, estado!.Fase);
    }

    [Fact]
    public async Task El_espectador_no_cuenta_para_la_pausa_ni_para_los_titulares()
    {
        var vigilante = Servicio<VigilanteDeConexiones>();
        await using var espectador = await _fabrica.ConectarAsync(_cookieAdmin, "esp-uno-aaaaaaaa");
        await espectador.EspiarAsync(_salaId);
        Assert.False(vigilante.HayStaff(_partida));

        // El lugar de árbitro estaba libre: el espectador no lo ocupó, y entra el primero que llega.
        var arbitro = await ArbitroDelDuenoAsync();
        Assert.True(vigilante.HayStaff(_partida));
        await arbitro.DisposeAsync();

        await EsperarAsync(() => !vigilante.HayStaff(_partida));
    }

    [Fact]
    public async Task Sin_rol_invitado_PIN_o_sin_sesion_no_pueden_espiar()
    {
        foreach (var cookie in new string?[] { null, _cookieSinRol, _cookieInvitado, _cookiePin, _cookieDueno })
        {
            await using var p = await _fabrica.ConectarAsync(cookie, "esp-malo-aaaaaaaa");
            var error = await Assert.ThrowsAsync<HubException>(() => p.EspiarAsync(_salaId));
            Assert.Contains("NoPermitido", error.Message);
        }

        Assert.DoesNotContain(await AuditoriaAsync(), a => a.Accion == "espiar");
        Assert.Equal(0, Servicio<ConexionesDeSala>().EspectadoresDe(_salaId));
    }

    [Fact]
    public async Task Quitar_el_rol_corta_al_espectador_y_la_siguiente_llamada_falla()
    {
        await using var espectador = await _fabrica.ConectarAsync(_cookieAdmin, "esp-uno-aaaaaaaa");
        await espectador.EspiarAsync(_salaId);
        await using var otraConexion = await _fabrica.ConectarAsync(_cookieAdmin, "esp-dos-aaaaaaaa");
        await QuitarRolAsync("luis@correo.com");

        var error = await Assert.ThrowsAsync<HubException>(() => otraConexion.EspiarAsync(_salaId));
        Servicio<ConexionesDeSala>().CortarDeCuenta((await IdDeAsync("luis@correo.com"))!);

        Assert.Contains("NoPermitido", error.Message);
        await EsperarAsync(() => espectador.Conexion.State == HubConnectionState.Disconnected);
        Assert.Equal(0, Servicio<ConexionesDeSala>().EspectadoresDe(_salaId));
    }

    [Fact]
    public async Task Espiar_una_sala_inexistente_es_NoEncontrada()
    {
        await using var espectador = await _fabrica.ConectarAsync(_cookieAdmin, "esp-uno-aaaaaaaa");

        var error = await Assert.ThrowsAsync<HubException>(() => espectador.EspiarAsync("no-existe"));

        Assert.Contains("NoEncontrada", error.Message);
    }

    [Fact]
    public async Task Sin_partida_en_curso_el_espectador_recibe_la_sala_sin_partida()
    {
        await Servicio<IServicioDePartidas>().EnviarAsync(_partida, new TerminarPartida { CommandId = Guid.NewGuid(), Rol = Rol.Sistema }, default);
        await using var espectador = await _fabrica.ConectarAsync(_cookieAdmin, "esp-uno-aaaaaaaa");

        var r = await espectador.EspiarAsync(_salaId);

        Assert.Equal(JsonValueKind.Null, r.GetProperty("partidaId").ValueKind);
    }

    // ---------- Tomar el control ----------

    [Fact]
    public async Task El_admin_toma_el_control_de_otra_sala_y_el_titular_sale_con_motivo_Organizador()
    {
        await using var titular = await _fabrica.ConectarAsync(_cookieInvitado, "celular-uno-aaaa");
        await titular.UnirseAsync(_partida, Rol.Staff);

        using var tomar = await PedirAsync(HttpMethod.Post, $"/api/admin/sesiones/{_salaId}/tomar", _cookieAdmin);
        Assert.Equal(HttpStatusCode.OK, tomar.StatusCode);
        var cookie = tomar.Headers.GetValues("Set-Cookie").Single().Split(';')[0];
        await using var admin = await _fabrica.ConectarAsync(cookie, "admin-uno-aaaaaa");
        var respuesta = await admin.TomarControlAsync(Rol.Staff);

        Assert.Equal("Tomado", respuesta.GetProperty("estado").GetString());
        Assert.Equal("Organizador", (await titular.EsperarEventoAsync("Desplazado")).GetProperty("motivo").GetString());
        Assert.Equal("Staff", (await admin.UnirseAsync(_partida, Rol.Staff)).GetProperty("tipo").GetString());
        Assert.Contains(("tomar-control", _salaId, "arbitro"), await AuditoriaAsync());
    }

    [Fact]
    public async Task El_admin_puede_tomar_el_presentador()
    {
        using var tomar = await PedirAsync(HttpMethod.Post, $"/api/admin/sesiones/{_salaId}/tomar?rol=presentador", _cookieAdmin);
        var cookie = tomar.Headers.GetValues("Set-Cookie").Single().Split(';')[0];
        await using var admin = await _fabrica.ConectarAsync(cookie, "admin-uno-aaaaaa");

        var respuesta = await admin.TomarControlAsync(Rol.Presentador);

        Assert.Equal("Tomado", respuesta.GetProperty("estado").GetString());
        Assert.Equal("Presentador", (await admin.UnirseAsync(_partida, Rol.Presentador)).GetProperty("tipo").GetString());
    }

    [Fact]
    public async Task Tomar_con_un_rol_invalido_es_400_y_en_una_sala_inexistente_404()
    {
        using var malRol = await PedirAsync(HttpMethod.Post, $"/api/admin/sesiones/{_salaId}/tomar?rol=otro", _cookieAdmin);
        using var noExiste = await PedirAsync(HttpMethod.Post, "/api/admin/sesiones/nada/tomar", _cookieAdmin);

        Assert.Equal(HttpStatusCode.BadRequest, malRol.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, noExiste.StatusCode);
    }

    [Fact]
    public async Task Un_admin_que_ya_perdio_el_rol_no_toma_el_control_con_la_cookie_que_guardo()
    {
        using var tomar = await PedirAsync(HttpMethod.Post, $"/api/admin/sesiones/{_salaId}/tomar", _cookieAdmin);
        var cookie = tomar.Headers.GetValues("Set-Cookie").Single().Split(';')[0];
        await QuitarRolAsync("luis@correo.com");
        await using var admin = await _fabrica.ConectarAsync(cookie, "admin-uno-aaaaaa");

        var respuesta = await admin.TomarControlAsync(Rol.Staff);

        Assert.Equal("NoEsDueno", respuesta.GetProperty("estado").GetString());
    }

    [Fact]
    public async Task Tomar_otra_sala_corta_las_conexiones_del_admin_en_su_propia_sala()
    {
        var cookieLuis = await CookieDeSuSalaAsync("luis@correo.com");
        var partidaLuis = await _fabrica.CrearPartidaAsync(cookieLuis);
        await using var enSuSala = await _fabrica.ConectarAsync(cookieLuis, "luis-uno-aaaaaaa");
        await enSuSala.UnirseAsync(partidaLuis, Rol.Staff);

        using var tomar = await PedirAsync(HttpMethod.Post, $"/api/admin/sesiones/{_salaId}/tomar", cookieLuis);

        Assert.Equal(HttpStatusCode.OK, tomar.StatusCode);
        await EsperarAsync(() => enSuSala.Conexion.State == HubConnectionState.Disconnected);
    }

    // ---------- Cambiar códigos y desconectar ----------

    [Fact]
    public async Task Cambiar_codigos_invalida_los_viejos_corta_esa_conexion_y_no_devuelve_codigos()
    {
        await using var arbitro = await ArbitroDelDuenoAsync();
        var cookiePresentador = await CookieDeCodigoAsync(_codigoPresentador);
        await using var presentador = await _fabrica.ConectarAsync(cookiePresentador, "presen-uno-aaaaa");
        await presentador.UnirseAsync(_partida, Rol.Presentador);

        using var r = await PedirAsync(HttpMethod.Post, $"/api/admin/sesiones/{_salaId}/cambiar-codigos", _cookieAdmin, new { rol = "presentador" });

        Assert.Equal(HttpStatusCode.NoContent, r.StatusCode);
        await EsperarAsync(() => presentador.Conexion.State == HubConnectionState.Disconnected);
        Assert.Equal(HubConnectionState.Connected, arbitro.Conexion.State);
        using var c = _fabrica.ClienteSinCookies();
        using var viejo = await c.PostAsJsonAsync("/api/sesion/codigo", new { codigo = _codigoPresentador });
        Assert.Equal(HttpStatusCode.Unauthorized, viejo.StatusCode);
        using var arbitroSigue = await c.PostAsJsonAsync("/api/sesion/codigo", new { codigo = _codigoArbitro });
        Assert.Equal(HttpStatusCode.OK, arbitroSigue.StatusCode);
        Assert.Contains(("cambiar-codigos", _salaId, "presentador"), await AuditoriaAsync());
    }

    [Fact]
    public async Task Cambiar_ambos_codigos_deja_fuera_a_todos()
    {
        await using var arbitro = await ArbitroDelDuenoAsync();

        using var r = await PedirAsync(HttpMethod.Post, $"/api/admin/sesiones/{_salaId}/cambiar-codigos", _cookieAdmin);

        Assert.Equal(HttpStatusCode.NoContent, r.StatusCode);
        await EsperarAsync(() => arbitro.Conexion.State == HubConnectionState.Disconnected);
        using var c = _fabrica.ClienteSinCookies();
        using var viejo = await c.PostAsJsonAsync("/api/sesion/codigo", new { codigo = _codigoArbitro });
        Assert.Equal(HttpStatusCode.Unauthorized, viejo.StatusCode);
        Assert.Contains(("cambiar-codigos", _salaId, "ambos"), await AuditoriaAsync());
    }

    [Fact]
    public async Task Cambiar_codigos_con_un_rol_invalido_es_400()
    {
        using var r = await PedirAsync(HttpMethod.Post, $"/api/admin/sesiones/{_salaId}/cambiar-codigos", _cookieAdmin, new { rol = "tablero" });

        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
    }

    [Fact]
    public async Task Desconectar_corta_los_celulares_pero_no_a_un_espectador_ni_cambia_los_codigos()
    {
        await using var arbitro = await ArbitroDelDuenoAsync();
        await using var espectador = await _fabrica.ConectarAsync(_cookieAdmin, "esp-uno-aaaaaaaa");
        await espectador.EspiarAsync(_salaId);

        using var r = await PedirAsync(HttpMethod.Post, $"/api/admin/sesiones/{_salaId}/desconectar", _cookieAdmin);

        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        Assert.Equal(1, (await r.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("desconectadas").GetInt32());
        await EsperarAsync(() => arbitro.Conexion.State == HubConnectionState.Disconnected);
        Assert.Equal(HubConnectionState.Connected, espectador.Conexion.State);
        using var c = _fabrica.ClienteSinCookies();
        using var codigoSirve = await c.PostAsJsonAsync("/api/sesion/codigo", new { codigo = _codigoArbitro });
        Assert.Equal(HttpStatusCode.OK, codigoSirve.StatusCode);
        Assert.Contains(await AuditoriaAsync(), a => a.Accion == "desconectar" && a.Objetivo == _salaId);
    }

    // ---------- Terminar partida y cerrar sala: piden la contraseña ----------

    [Theory]
    [InlineData("terminar-partida")]
    [InlineData("cerrar")]
    public async Task Las_acciones_destructivas_rechazan_contrasena_mala_o_ausente_y_no_hacen_nada(string accion)
    {
        await using var arbitro = await ArbitroDelDuenoAsync();

        using var mala = await PedirAsync(HttpMethod.Post, $"/api/admin/sesiones/{_salaId}/{accion}", _cookieAdmin, new { contrasena = "Otra12345" });
        using var vacia = await PedirAsync(HttpMethod.Post, $"/api/admin/sesiones/{_salaId}/{accion}", _cookieAdmin, new { contrasena = "" });
        using var sinCampo = await PedirAsync(HttpMethod.Post, $"/api/admin/sesiones/{_salaId}/{accion}", _cookieAdmin, new { });

        // 400 { error: "contrasena" } (R-ADM-11): nunca 401, para que el cliente no lo tome por una sesión caída.
        foreach (var r in new[] { mala, vacia, sinCampo })
        {
            Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
            Assert.Equal("contrasena", (await r.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString());
        }

        Assert.Equal(HubConnectionState.Connected, arbitro.Conexion.State);
        Assert.False((await Servicio<IServicioDePartidas>().EstadoAsync(_partida, default))!.Terminal);
        Assert.NotNull(await Servicio<ServicioDeSalas>().AbiertaAsync(_salaId, default));
        Assert.DoesNotContain(await AuditoriaAsync(), a => a.Accion is "terminar-partida" or "cerrar-sala");
    }

    [Fact]
    public async Task La_contrasena_de_otra_cuenta_no_sirve()
    {
        // Luis cambia su contraseña; la de Ana (Clave12345) ya no es la suya.
        await using (var alcance = _fabrica.Services.CreateAsyncScope())
        {
            var usuarios = alcance.ServiceProvider.GetRequiredService<UserManager<Cuenta>>();
            var luis = (await usuarios.FindByEmailAsync("luis@correo.com"))!;
            await usuarios.RemovePasswordAsync(luis);
            await usuarios.AddPasswordAsync(luis, "Distinta12345");
        }

        var cookie = await LoguearAsync("luis@correo.com", "Distinta12345");

        using var r = await PedirAsync(HttpMethod.Post, $"/api/admin/sesiones/{_salaId}/cerrar", cookie, new { contrasena = Clave });

        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
    }

    [Fact]
    public async Task Terminar_la_partida_la_deja_abandonada_y_conserva_la_sala()
    {
        await using var arbitro = await ArbitroDelDuenoAsync();

        using var r = await PedirAsync(HttpMethod.Post, $"/api/admin/sesiones/{_salaId}/terminar-partida", _cookieAdmin, new { contrasena = Clave });

        Assert.Equal(HttpStatusCode.NoContent, r.StatusCode);
        var estado = await Servicio<IServicioDePartidas>().EstadoAsync(_partida, default);
        Assert.Equal(Fase.Abandonada, estado!.Fase);
        Assert.NotNull(await Servicio<ServicioDeSalas>().AbiertaAsync(_salaId, default));
        Assert.Equal(HubConnectionState.Connected, arbitro.Conexion.State);
        Assert.Contains(("terminar-partida", _salaId, null), await AuditoriaAsync());
        using var otra = await PedirAsync(HttpMethod.Post, $"/api/admin/sesiones/{_salaId}/terminar-partida", _cookieAdmin, new { contrasena = Clave });
        Assert.Equal(HttpStatusCode.Conflict, otra.StatusCode);
    }

    [Fact]
    public async Task El_espectador_ve_el_final_cuando_se_termina_la_partida_sin_que_se_cierre_su_conexion()
    {
        await using var espectador = await _fabrica.ConectarAsync(_cookieAdmin, "esp-uno-aaaaaaaa");
        await espectador.EspiarAsync(_salaId);

        using var r = await PedirAsync(HttpMethod.Post, $"/api/admin/sesiones/{_salaId}/terminar-partida", _cookieAdmin, new { contrasena = Clave });

        Assert.Equal(HttpStatusCode.NoContent, r.StatusCode);
        var vista = await espectador.EsperarVistaAsync(v => v.GetProperty("payload").GetProperty("comun").GetProperty("fase").GetString() == "Abandonada");
        Assert.Equal("Abandonada", vista.GetProperty("payload").GetProperty("comun").GetProperty("fase").GetString());
        Assert.Equal(HubConnectionState.Connected, espectador.Conexion.State);
    }

    [Fact]
    public async Task Cerrar_la_sala_corta_a_todos_libera_los_codigos_y_deja_abrir_otra()
    {
        await using var arbitro = await ArbitroDelDuenoAsync();
        await using var espectador = await _fabrica.ConectarAsync(_cookieAdmin, "esp-uno-aaaaaaaa");
        await espectador.EspiarAsync(_salaId);

        using var r = await PedirAsync(HttpMethod.Post, $"/api/admin/sesiones/{_salaId}/cerrar", _cookieAdmin, new { contrasena = Clave });

        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        Assert.Equal(1, (await r.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("desconectadas").GetInt32());
        await EsperarAsync(() => arbitro.Conexion.State == HubConnectionState.Disconnected);
        await EsperarAsync(() => espectador.Conexion.State == HubConnectionState.Disconnected);
        Assert.Empty(Servicio<ConexionesDeSala>().DeSala(_salaId));
        Assert.Null(await Servicio<ServicioDeSalas>().AbiertaAsync(_salaId, default));
        Assert.Equal(Fase.Abandonada, (await Servicio<IServicioDePartidas>().EstadoAsync(_partida, default))!.Fase);
        using var c = _fabrica.ClienteSinCookies();
        using var viejo = await c.PostAsJsonAsync("/api/sesion/codigo", new { codigo = _codigoArbitro });
        Assert.Equal(HttpStatusCode.Unauthorized, viejo.StatusCode);
        Assert.Contains(await AuditoriaAsync(), a => a.Accion == "cerrar-sala" && a.Objetivo == _salaId);
        // El dueño abre otra sala con su cuenta.
        await CookieDeSuSalaAsync("ana@correo.com");
        Assert.NotEqual(_salaId, (await Servicio<ServicioDeSalas>().AbiertasAsync(default)).Single().Id);
    }

    [Fact]
    public async Task Un_admin_cierra_su_propia_sala()
    {
        await CookieDeSuSalaAsync("luis@correo.com");
        var suSala = (await Servicio<ServicioDeSalas>().AbiertasAsync(default)).Single(s => s.Id != _salaId).Id;

        using var r = await PedirAsync(HttpMethod.Post, $"/api/admin/sesiones/{suSala}/cerrar", await LoguearAsync("luis@correo.com"), new { contrasena = Clave });

        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
    }
}

internal static class PantallaDeEspectador
{
    public static Task<JsonElement> EspiarAsync(this Pantalla pantalla, string salaId) => pantalla.Conexion.InvokeAsync<JsonElement>("Espiar", salaId);
}
