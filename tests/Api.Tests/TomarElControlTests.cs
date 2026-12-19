using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using CienChamacos.Application;
using CienChamacos.Domain;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace CienChamacos.Api.Tests;

/// <summary>R-SAL-14: el dueño de la cuenta toma el árbitro sin permiso del titular. El servidor lo comprueba en cada llamada
/// (cuenta vigente y anfitriona de la sala); un invitado con código, el PIN de casa o una cuenta ajena no pueden.</summary>
public sealed partial class TomarElControlTests : IAsyncLifetime, IDisposable
{
    private const string InstanciaTitular = "celular-uno-aaaa";
    private const string InstanciaDuenoUno = "dueno-uno-aaaaaa";
    private const string InstanciaDuenoDos = "dueno-dos-bbbbbb";

    private readonly CorreoFalso _correo = new();
    private readonly FabricaDeJuego _fabrica;
    private string _cookieCuenta = "";
    private string _cookieDueno = "";
    private string _codigoPresentador = "";
    private string _cookieInvitado = "";
    private string _partida = "";

    public TomarElControlTests()
    {
        _fabrica = new FabricaDeJuego
        {
            UsarMotorReal = true,
            Ajustes = { ["Juego:PlazoDeEntradaSegundos"] = "1" },
            ServiciosExtra = s =>
            {
                s.RemoveAll<ICorreo>();
                s.AddSingleton<ICorreo>(_correo);
            },
        };
    }

    public async Task InitializeAsync()
    {
        using var c = _fabrica.CreateDefaultClient();
        (await c.PostAsJsonAsync("/api/cuentas", new { terminos = Api.Cuentas.ServicioDeCuentas.VersionDeTerminos, nombre = "Ana", correo = "ana@correo.com", contrasena = "Clave12345" })).Dispose();
        using var confirma = await c.PostAsJsonAsync("/api/cuentas/confirmar", new { correo = "ana@correo.com", codigo = _correo.UltimoCodigo("ana@correo.com") });
        confirma.EnsureSuccessStatusCode();
        _cookieCuenta = confirma.Headers.GetValues("Set-Cookie").Single().Split(';')[0];

        using var entra = await Post(c, "/api/cuentas/sala/entrar", _cookieCuenta);
        entra.EnsureSuccessStatusCode();
        _cookieDueno = entra.Headers.GetValues("Set-Cookie").Single().Split(';')[0];
        var codigos = await entra.Content.ReadFromJsonAsync<JsonElement>();
        var codigo = codigos.GetProperty("arbitro").GetString();
        _codigoPresentador = codigos.GetProperty("presentador").GetString()!;

        using var sinCookies = _fabrica.ClienteSinCookies();
        using var invitado = await sinCookies.PostAsJsonAsync("/api/sesion/codigo", new { codigo });
        invitado.EnsureSuccessStatusCode();
        _cookieInvitado = invitado.Headers.GetValues("Set-Cookie").Single(h => h.StartsWith("cc_sesion=", StringComparison.Ordinal)).Split(';')[0];

        _partida = await _fabrica.CrearPartidaAsync(_cookieDueno);
    }

    public async Task DisposeAsync() => await _fabrica.DisposeAsync();

    public void Dispose()
    {
        _fabrica.Dispose();
        _fabrica.BorrarCarpeta();
    }

    [Fact]
    public async Task El_dueno_toma_el_control_y_el_titular_sale_avisado_con_motivo_Organizador()
    {
        await using var titular = await TitularAsync();
        await using var dueno = await _fabrica.ConectarAsync(_cookieDueno, InstanciaDuenoUno);

        var respuesta = await dueno.TomarControlAsync(Rol.Staff);

        Assert.Equal("Tomado", respuesta.GetProperty("estado").GetString());
        var aviso = await titular.EsperarEventoAsync("Desplazado");
        Assert.Equal("Organizador", aviso.GetProperty("motivo").GetString());
        Assert.Equal("Staff", aviso.GetProperty("rol").GetString());
        await EsperarAsync(() => titular.Conexion.State == HubConnectionState.Disconnected);
        Assert.Equal("Staff", (await dueno.UnirseAsync(_partida, Rol.Staff)).GetProperty("tipo").GetString());
        Assert.Equal(HubConnectionState.Connected, dueno.Conexion.State);
    }

    [Fact]
    public async Task Quien_cede_el_puesto_por_el_plazo_sigue_recibiendo_el_motivo_Cedio()
    {
        await using var titular = await TitularAsync();
        await using var nuevo = await _fabrica.ConectarAsync(_cookieInvitado, "celular-dos-bbbb");

        await nuevo.PedirEntradaAsync(Rol.Staff);

        Assert.Equal("Cedio", (await titular.EsperarEventoAsync("Desplazado")).GetProperty("motivo").GetString());
    }

    [Fact]
    public async Task Un_invitado_con_el_codigo_no_puede_tomar_el_control_ni_se_le_ofrece()
    {
        await using var titular = await TitularAsync();
        await using var invitado = await _fabrica.ConectarAsync(_cookieInvitado, "celular-dos-bbbb");
        await using var dueno = await _fabrica.ConectarAsync(_cookieDueno, InstanciaDuenoUno);

        var delInvitado = await invitado.PedirEntradaAsync(Rol.Staff);
        var respuesta = await invitado.TomarControlAsync(Rol.Staff);
        var delDueno = await dueno.PedirEntradaAsync(Rol.Staff);

        Assert.False(delInvitado.GetProperty("puedeTomar").GetBoolean());
        Assert.Equal("NoEsDueno", respuesta.GetProperty("estado").GetString());
        Assert.True(delDueno.GetProperty("puedeTomar").GetBoolean());
        Assert.False(titular.LlegoEvento("Desplazado"));
        Assert.Equal(HubConnectionState.Connected, titular.Conexion.State);
    }

    [Fact]
    public async Task El_PIN_de_casa_no_puede_tomar_el_control()
    {
        await using var pin = await _fabrica.ConectarAsync(await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff), "celular-pin-aaaa");

        var error = await Assert.ThrowsAsync<HubException>(() => pin.TomarControlAsync(Rol.Staff));

        Assert.Contains("NoPermitido", error.Message);
    }

    [Fact]
    public async Task Sin_ser_titular_ni_dueno_no_se_puede_tomar_el_presentador_con_cookie_de_arbitro()
    {
        await using var invitado = await _fabrica.ConectarAsync(_cookieInvitado, "celular-dos-bbbb");

        var error = await Assert.ThrowsAsync<HubException>(() => invitado.TomarControlAsync(Rol.Presentador));

        Assert.Contains("NoPermitido", error.Message);
    }

    [Fact]
    public async Task Si_alguien_esperaba_entrar_recibe_Desplazada_y_no_cuenta_como_rechazo()
    {
        await using var titular = await TitularAsync();
        await using var espera = await _fabrica.ConectarAsync(_cookieInvitado, "celular-dos-bbbb");
        await using var dueno = await _fabrica.ConectarAsync(_cookieDueno, InstanciaDuenoUno);
        await espera.PedirEntradaAsync(Rol.Staff);
        await titular.EsperarEventoAsync("SolicitudDeEntrada");

        await dueno.TomarControlAsync(Rol.Staff);

        Assert.Equal("Desplazada", (await espera.EsperarEventoAsync("EntradaResuelta")).GetProperty("resultado").GetString());
        var error = await Assert.ThrowsAsync<HubException>(() => espera.UnirseAsync(_partida, Rol.Staff));
        Assert.Contains("Ocupado", error.Message);
        await Task.Delay(TimeSpan.FromMilliseconds(1500));
        Assert.Equal(1, EventosDe(espera, "EntradaResuelta"));
    }

    [Fact]
    public async Task El_celular_desalojado_no_puede_volver_a_pedir_entrada_mientras_el_dueno_tenga_el_puesto()
    {
        await using var titular = await TitularAsync();
        await using var dueno = await _fabrica.ConectarAsync(_cookieDueno, InstanciaDuenoUno);
        await dueno.TomarControlAsync(Rol.Staff);
        await dueno.UnirseAsync(_partida, Rol.Staff);
        await EsperarAsync(() => titular.Conexion.State == HubConnectionState.Disconnected);

        await using var vuelve = await _fabrica.ConectarAsync(_cookieInvitado, InstanciaTitular);
        var alUnirse = await Assert.ThrowsAsync<HubException>(() => vuelve.UnirseAsync(_partida, Rol.Staff));
        var alPedir = await vuelve.PedirEntradaAsync(Rol.Staff);

        Assert.Contains("Desplazado", alUnirse.Message);
        Assert.Equal("Desalojado", alPedir.GetProperty("estado").GetString());
        Assert.False(vuelve.LlegoEvento("SolicitudDeEntrada"));
        Assert.Equal(HubConnectionState.Connected, dueno.Conexion.State);
    }

    [Fact]
    public async Task Tomar_el_control_durante_la_gracia_del_titular_caido_le_quita_el_lugar_guardado()
    {
        var titular = await TitularAsync();
        await titular.DisposeAsync();
        await using var dueno = await _fabrica.ConectarAsync(_cookieDueno, InstanciaDuenoUno);

        var respuesta = await dueno.TomarControlAsync(Rol.Staff);
        await dueno.UnirseAsync(_partida, Rol.Staff);

        Assert.Equal("Tomado", respuesta.GetProperty("estado").GetString());
        await using var vuelve = await _fabrica.ConectarAsync(_cookieInvitado, InstanciaTitular);
        var error = await Assert.ThrowsAsync<HubException>(() => vuelve.UnirseAsync(_partida, Rol.Staff));
        Assert.Contains("Desplazado", error.Message);
    }

    [Fact]
    public async Task Si_el_dueno_ya_es_el_titular_tomar_el_control_no_desplaza_a_nadie()
    {
        await using var dueno = await _fabrica.ConectarAsync(_cookieDueno, InstanciaDuenoUno);
        await dueno.UnirseAsync(_partida, Rol.Staff);
        await using var otraPestana = await _fabrica.ConectarAsync(_cookieDueno, InstanciaDuenoUno);

        var respuesta = await otraPestana.TomarControlAsync(Rol.Staff);

        Assert.Equal("Tomado", respuesta.GetProperty("estado").GetString());
        Assert.False(dueno.LlegoEvento("Desplazado"));
    }

    [Fact]
    public async Task Mas_de_tres_tomas_en_un_minuto_se_limitan()
    {
        await using var titular = await TitularAsync();
        await using var uno = await _fabrica.ConectarAsync(_cookieDueno, InstanciaDuenoUno);
        await uno.TomarControlAsync(Rol.Staff);
        await using var dos = await _fabrica.ConectarAsync(_cookieDueno, InstanciaDuenoDos);
        await dos.TomarControlAsync(Rol.Staff);
        await using var tres = await _fabrica.ConectarAsync(_cookieDueno, InstanciaDuenoUno);
        await tres.TomarControlAsync(Rol.Staff);
        await using var cuatro = await _fabrica.ConectarAsync(_cookieDueno, InstanciaDuenoDos);

        var error = await Assert.ThrowsAsync<HubException>(() => cuatro.TomarControlAsync(Rol.Staff));

        Assert.Contains("Limitado", error.Message);
    }

    [Fact]
    public async Task Solo_la_cuenta_anfitriona_de_una_sala_abierta_es_su_dueno()
    {
        var salas = _fabrica.Services.GetRequiredService<ServicioDeSalas>();
        var sala = await salas.AbrirAsync("cuenta-ana", "Posada", default);

        Assert.True(await salas.EsAnfitrionAsync(sala.Id, "cuenta-ana", default));
        Assert.False(await salas.EsAnfitrionAsync(sala.Id, "cuenta-beto", default));
        Assert.False(await salas.EsAnfitrionAsync(sala.Id, "", default));
        Assert.False(await salas.EsAnfitrionAsync(sala.Id, ServicioDeSalas.Casa, default));
        Assert.False(await salas.EsAnfitrionAsync("no-existe", "cuenta-ana", default));
        await salas.CerrarAsync(sala.Id, default);
        Assert.False(await salas.EsAnfitrionAsync(sala.Id, "cuenta-ana", default));
    }

    [Fact]
    public async Task Entrar_como_presentador_da_una_cookie_de_presentador_con_la_marca_de_la_cuenta()
    {
        var presentador = await DuenoComoPresentadorAsync();

        await using var pantalla = await _fabrica.ConectarAsync(presentador, InstanciaDuenoUno);
        Assert.Equal("Presentador", (await pantalla.UnirseAsync(_partida, Rol.Presentador)).GetProperty("tipo").GetString());
        await Assert.ThrowsAsync<HubException>(() => pantalla.UnirseAsync(_partida, Rol.Staff));
        // Y sin cuerpo (o con «arbitro») sigue entrando como árbitro, como antes.
        await using var arbitro = await _fabrica.ConectarAsync(_cookieDueno, InstanciaDuenoDos);
        Assert.Equal("Staff", (await arbitro.UnirseAsync(_partida, Rol.Staff)).GetProperty("tipo").GetString());
    }

    [Fact]
    public async Task Entrar_a_su_sala_sin_cuerpo_ni_tipo_de_contenido_sigue_dando_la_cookie_de_arbitro()
    {
        using var c = _fabrica.CreateDefaultClient();
        using var m = new HttpRequestMessage(HttpMethod.Post, "/api/cuentas/sala/entrar");
        m.Headers.Add("Cookie", _cookieCuenta);

        using var r = await c.SendAsync(m);

        Assert.Equal(System.Net.HttpStatusCode.OK, r.StatusCode);
        await using var arbitro = await _fabrica.ConectarAsync(r.Headers.GetValues("Set-Cookie").Single().Split(';')[0], InstanciaDuenoUno);
        Assert.Equal("Staff", (await arbitro.UnirseAsync(_partida, Rol.Staff)).GetProperty("tipo").GetString());
    }

    [Fact]
    public async Task Un_rol_que_no_existe_al_entrar_a_su_sala_es_una_peticion_incorrecta()
    {
        using var c = _fabrica.CreateDefaultClient();

        using var r = await Post(c, "/api/cuentas/sala/entrar?rol=tablero", _cookieCuenta);

        Assert.Equal(System.Net.HttpStatusCode.BadRequest, r.StatusCode);
    }

    [Fact]
    public async Task El_dueno_toma_el_presentador_con_su_cookie_de_presentador()
    {
        var cookiePresentador = await DuenoComoPresentadorAsync();
        var invitado = await EntrarConCodigoAsync(_codigoPresentador);
        await using var titular = await _fabrica.ConectarAsync(invitado, "celular-tres-cccc");
        await titular.UnirseAsync(_partida, Rol.Presentador);
        await using var dueno = await _fabrica.ConectarAsync(cookiePresentador, InstanciaDuenoUno);

        var respuesta = await dueno.TomarControlAsync(Rol.Presentador);

        Assert.Equal("Tomado", respuesta.GetProperty("estado").GetString());
        var aviso = await titular.EsperarEventoAsync("Desplazado");
        Assert.Equal("Presentador", aviso.GetProperty("rol").GetString());
        Assert.Equal("Organizador", aviso.GetProperty("motivo").GetString());
        Assert.Equal("Presentador", (await dueno.UnirseAsync(_partida, Rol.Presentador)).GetProperty("tipo").GetString());
        // El invitado con el código del presentador no es el dueño: no puede tomar.
        await using var otro = await _fabrica.ConectarAsync(invitado, "celular-cuatro-dddd");
        Assert.Equal("NoEsDueno", (await otro.TomarControlAsync(Rol.Presentador)).GetProperty("estado").GetString());
    }

    [Fact]
    public async Task Cambiar_el_codigo_del_presentador_desde_la_sesion_de_presentador_renueva_su_cookie_y_deja_fuera_a_los_demas()
    {
        var cookiePresentador = await DuenoComoPresentadorAsync();
        var invitado = await EntrarConCodigoAsync(_codigoPresentador);
        using var c = _fabrica.CreateDefaultClient();

        using var cambia = await Post(c, "/api/cuentas/sala/cambiar", cookiePresentador, new { rol = "presentador" });

        Assert.Equal(System.Net.HttpStatusCode.OK, cambia.StatusCode);
        var renovada = cambia.Headers.GetValues("Set-Cookie").Single().Split(';')[0];
        await using var dueno = await _fabrica.ConectarAsync(renovada, InstanciaDuenoUno);
        Assert.Equal("Presentador", (await dueno.UnirseAsync(_partida, Rol.Presentador)).GetProperty("tipo").GetString());
        await using var fuera = await _fabrica.ConectarAsync(invitado, "celular-tres-cccc");
        await Assert.ThrowsAsync<HubException>(() => fuera.UnirseAsync(_partida, Rol.Presentador));
    }

    [Fact]
    public async Task Cambiar_el_codigo_del_arbitro_desde_la_sesion_de_presentador_no_cambia_el_rol_de_su_cookie()
    {
        var cookiePresentador = await DuenoComoPresentadorAsync();
        using var c = _fabrica.CreateDefaultClient();

        using var cambia = await Post(c, "/api/cuentas/sala/cambiar", cookiePresentador, new { rol = "arbitro" });

        Assert.Equal(System.Net.HttpStatusCode.OK, cambia.StatusCode);
        Assert.Empty(cambia.Headers.TryGetValues("Set-Cookie", out var nuevas) ? nuevas : []);
        await using var dueno = await _fabrica.ConectarAsync(cookiePresentador, InstanciaDuenoUno);
        Assert.Equal("Presentador", (await dueno.UnirseAsync(_partida, Rol.Presentador)).GetProperty("tipo").GetString());
    }

    [Fact]
    public async Task Un_arbitro_desplazado_que_toca_Salir_no_desvincula_la_pantalla_grande()
    {
        var cookieTele = await VincularPantallaAsync(_cookieInvitado);
        await using var titular = await TitularAsync();
        await using var dueno = await _fabrica.ConectarAsync(_cookieDueno, InstanciaDuenoUno);
        await dueno.TomarControlAsync(Rol.Staff);
        await dueno.UnirseAsync(_partida, Rol.Staff);
        await EsperarAsync(() => titular.Conexion.State == HubConnectionState.Disconnected);

        using (var salirDesplazado = await Salir(_cookieInvitado))
        {
            Assert.Equal(System.Net.HttpStatusCode.NoContent, salirDesplazado.StatusCode);
        }

        await using var tele = await _fabrica.ConectarAsync(cookieTele);
        Assert.Equal("Tablero", (await tele.UnirseAsync(_partida, Rol.Tablero)).GetProperty("tipo").GetString());
        // La pantalla sigue mostrando el juego aunque después también salga el dueño (decisión del 18 dic).
        using (var salirDueno = await Salir(_cookieDueno))
        {
            Assert.Equal(System.Net.HttpStatusCode.NoContent, salirDueno.StatusCode);
        }

        await using var teleDespues = await _fabrica.ConectarAsync(cookieTele);
        Assert.Equal("Tablero", (await teleDespues.UnirseAsync(_partida, Rol.Tablero)).GetProperty("tipo").GetString());
    }

    [Fact]
    public async Task El_arbitro_que_vinculo_la_pantalla_y_toca_Salir_sigue_desvinculandola()
    {
        var cookieTele = await VincularPantallaAsync(_cookieDueno);
        await using var dueno = await _fabrica.ConectarAsync(_cookieDueno, InstanciaDuenoUno);
        await dueno.UnirseAsync(_partida, Rol.Staff);

        using (var salir = await Salir(_cookieDueno))
        {
            Assert.Equal(System.Net.HttpStatusCode.NoContent, salir.StatusCode);
        }

        await using var tele = await _fabrica.ConectarAsync(cookieTele);
        await Assert.ThrowsAsync<HubException>(() => tele.UnirseAsync(_partida, Rol.Tablero));
    }

    private async Task<string> DuenoComoPresentadorAsync()
    {
        using var c = _fabrica.CreateDefaultClient();
        using var r = await Post(c, "/api/cuentas/sala/entrar?rol=presentador", _cookieCuenta);
        r.EnsureSuccessStatusCode();
        return r.Headers.GetValues("Set-Cookie").Single().Split(';')[0];
    }

    private async Task<string> EntrarConCodigoAsync(string codigo)
    {
        using var sinCookies = _fabrica.ClienteSinCookies();
        using var r = await sinCookies.PostAsJsonAsync("/api/sesion/codigo", new { codigo });
        r.EnsureSuccessStatusCode();
        return r.Headers.GetValues("Set-Cookie").Single(h => h.StartsWith("cc_sesion=", StringComparison.Ordinal)).Split(';')[0];
    }

    /// <summary>R-SAL-10: vincula una pantalla grande al árbitro de esa cookie y devuelve la cookie de la pantalla.</summary>
    private async Task<string> VincularPantallaAsync(string cookieArbitro)
    {
        using var c = _fabrica.CreateDefaultClient();
        using var pide = await Post(c, "/api/vinculos", null);
        var vinculo = await pide.Content.ReadFromJsonAsync<JsonElement>();
        using var confirma = await Post(c, "/api/vinculos/confirmar", cookieArbitro, new { numero = vinculo.GetProperty("numero").GetString() });
        Assert.Equal(System.Net.HttpStatusCode.NoContent, confirma.StatusCode);
        using var canje = await Post(c, "/api/vinculos/canjear", null, new { secreto = vinculo.GetProperty("secreto").GetString() });
        Assert.Equal(System.Net.HttpStatusCode.NoContent, canje.StatusCode);
        return canje.Headers.GetValues("Set-Cookie").Single().Split(';')[0];
    }

    private async Task<HttpResponseMessage> Salir(string cookie)
    {
        using var c = _fabrica.CreateDefaultClient();
        using var m = new HttpRequestMessage(HttpMethod.Delete, "/api/sesion");
        m.Headers.Add("Cookie", cookie);
        return await c.SendAsync(m);
    }

    private async Task<Pantalla> TitularAsync()
    {
        var titular = await _fabrica.ConectarAsync(_cookieInvitado, InstanciaTitular);
        await titular.UnirseAsync(_partida, Rol.Staff);
        return titular;
    }

    private static int EventosDe(Pantalla pantalla, string nombre) => pantalla.LlegoEvento(nombre) ? 1 : 0;

    private static async Task<HttpResponseMessage> Post(HttpClient c, string url, string? cookie, object? cuerpo = null)
    {
        using var m = new HttpRequestMessage(HttpMethod.Post, url) { Content = JsonContent.Create(cuerpo ?? new { }) };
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
