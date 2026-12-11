using System.Net;
using System.Text.Json;
using CienChamacos.Domain;
using Microsoft.AspNetCore.SignalR;

namespace CienChamacos.Api.Tests;

public sealed class HubDeJuegoTests : IAsyncLifetime, IDisposable
{
    private readonly FabricaDeJuego _fabrica = new();
    private string _cookieStaff = "";
    private string _partidaId = "";

    public async Task InitializeAsync()
    {
        _cookieStaff = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        _partidaId = await _fabrica.CrearPartidaAsync(_cookieStaff);
    }

    [Fact]
    public async Task Staff_se_une_manda_un_comando_y_recibe_la_vista_nueva()
    {
        await using var staff = await _fabrica.ConectarAsync(_cookieStaff);

        var inicial = await staff.UnirseAsync(_partidaId, Rol.Staff);
        Assert.Equal("Staff", inicial.GetProperty("tipo").GetString());
        Assert.Equal("Preparando", Fase(inicial));

        var resultado = await staff.EnviarAsync("EmpezarPartida");
        Assert.True(resultado.GetProperty("aceptado").GetBoolean());
        Assert.Equal(1, resultado.GetProperty("version").GetInt64());

        var vista = await staff.EsperarVistaAsync(v => Fase(v) == "Control");
        Assert.Equal(inicial.GetProperty("seq").GetInt64() + 1, vista.GetProperty("seq").GetInt64());
        Assert.Equal("Los Tamaleros", vista.GetProperty("payload").GetProperty("comun").GetProperty("a").GetProperty("nombre").GetString());
    }

    [Fact]
    public async Task Payload_con_enums_como_texto_y_mismo_commandId_devuelve_el_mismo_resultado()
    {
        await using var staff = await _fabrica.ConectarAsync(_cookieStaff);
        await staff.UnirseAsync(_partidaId, Rol.Staff);
        await staff.EnviarAsync("EmpezarPartida");

        var id = Guid.NewGuid();
        var primero = await staff.EnviarAsync("Revelar", new { numero = 2 }, id);
        var segundo = await staff.EnviarAsync("Revelar", new { numero = 2 }, id);

        Assert.True(primero.GetProperty("aceptado").GetBoolean());
        Assert.Equal(primero.GetRawText(), segundo.GetRawText());
    }

    [Fact]
    public async Task Un_rechazo_devuelve_el_codigo_como_texto_y_manda_Aviso()
    {
        await using var staff = await _fabrica.ConectarAsync(_cookieStaff);
        await staff.UnirseAsync(_partidaId, Rol.Staff);

        var resultado = await staff.EnviarAsync("MarcarX");

        Assert.False(resultado.GetProperty("aceptado").GetBoolean());
        Assert.Equal("EstadoInvalido", resultado.GetProperty("rechazo").GetProperty("codigo").GetString());
        await EsperarAsync(() => staff.Avisos.Count > 0);
        Assert.Equal("Rechazado", staff.Avisos[0].GetProperty("tipo").GetString());
    }

    [Theory]
    [InlineData("NoExiste", null)]
    [InlineData("Revelar", "{\"numero\":\"tres\"}")]
    public async Task Tipo_desconocido_o_payload_invalido_es_DatosInvalidos(string tipo, string? payload)
    {
        await using var staff = await _fabrica.ConectarAsync(_cookieStaff);
        await staff.UnirseAsync(_partidaId, Rol.Staff);

        var resultado = await staff.EnviarAsync(tipo, payload is null ? null : JsonDocument.Parse(payload).RootElement);

        Assert.Equal("DatosInvalidos", resultado.GetProperty("rechazo").GetProperty("codigo").GetString());
    }

    [Fact]
    public async Task ADR_0009_sin_cookie_no_se_puede_unir_como_staff_ni_presentador()
    {
        await using var tablero = await _fabrica.ConectarAsync();

        await Assert.ThrowsAsync<HubException>(() => tablero.UnirseAsync(_partidaId, Rol.Staff));
        await Assert.ThrowsAsync<HubException>(() => tablero.UnirseAsync(_partidaId, Rol.Presentador));
    }

    [Fact]
    public async Task A2_el_tablero_no_puede_mandar_comandos()
    {
        await using var tablero = await _fabrica.ConectarAsync();
        await tablero.UnirseAsync(_partidaId, Rol.Tablero);

        var resultado = await tablero.EnviarAsync("EmpezarPartida");

        Assert.Equal("NoPermitido", resultado.GetProperty("rechazo").GetProperty("codigo").GetString());
    }

    [Fact]
    public async Task D_51_el_staff_ve_el_tablero_conectado_su_sonido_y_cuando_se_va()
    {
        await using var staff = await _fabrica.ConectarAsync(_cookieStaff);
        var inicial = await staff.UnirseAsync(_partidaId, Rol.Staff);
        Assert.False(Tablero(inicial).GetProperty("conectado").GetBoolean());

        var tablero = await _fabrica.ConectarAsync();
        await tablero.UnirseAsync(_partidaId, Rol.Tablero);
        var conectado = await staff.EsperarVistaAsync(v => Tablero(v).GetProperty("conectado").GetBoolean());
        Assert.False(Tablero(conectado).GetProperty("sonidoActivo").GetBoolean());

        await tablero.Conexion.InvokeCoreAsync("InformarSonido", typeof(object), [true]);
        await staff.EsperarVistaAsync(v => Tablero(v).GetProperty("sonidoActivo").GetBoolean());

        await tablero.DisposeAsync();
        var fuera = await staff.EsperarVistaAsync(v => !Tablero(v).GetProperty("conectado").GetBoolean());
        Assert.False(Tablero(fuera).GetProperty("sonidoActivo").GetBoolean());
    }

    [Fact]
    public async Task D_51_solo_el_tablero_informa_su_sonido_y_el_tablero_no_ve_el_indicador()
    {
        await using var staff = await _fabrica.ConectarAsync(_cookieStaff);
        await staff.UnirseAsync(_partidaId, Rol.Staff);
        await Assert.ThrowsAsync<HubException>(() => staff.Conexion.InvokeCoreAsync("InformarSonido", typeof(object), [true]));

        await using var sinUnirse = await _fabrica.ConectarAsync();
        await Assert.ThrowsAsync<HubException>(() => sinUnirse.Conexion.InvokeCoreAsync("InformarSonido", typeof(object), [true]));

        await using var tablero = await _fabrica.ConectarAsync();
        var vista = await tablero.UnirseAsync(_partidaId, Rol.Tablero);
        Assert.False(vista.GetProperty("payload").TryGetProperty("tablero", out _));
    }

    private static JsonElement Tablero(JsonElement sobre) => sobre.GetProperty("payload").GetProperty("tablero");

    [Fact]
    public async Task ADR_0009_el_tablero_solo_recibe_vistas_de_tablero_sin_respuestas_sin_revelar()
    {
        await using var tablero = await _fabrica.ConectarAsync();
        await using var staff = await _fabrica.ConectarAsync(_cookieStaff);
        var presentadorCookie = await _fabrica.IniciarSesionAsync(Rol.Presentador, FabricaDeJuego.PinPresentador);
        await using var presentador = await _fabrica.ConectarAsync(presentadorCookie);
        var inicial = await tablero.UnirseAsync(_partidaId, Rol.Tablero);
        await staff.UnirseAsync(_partidaId, Rol.Staff);
        await presentador.UnirseAsync(_partidaId, Rol.Presentador);

        await staff.EnviarAsync("EmpezarPartida");
        await staff.EnviarAsync("Revelar", new { numero = 2 });
        await tablero.EsperarVistaAsync(v => v.GetRawText().Contains("CENTINELA_BUNUELOS", StringComparison.Ordinal));
        await presentador.EsperarVistaAsync(v => v.GetRawText().Contains("CENTINELA_BUNUELOS\",\"puntos\":16", StringComparison.Ordinal) && v.GetRawText().Contains("\"revelada\":true", StringComparison.Ordinal));

        var todas = tablero.Recibidas.Prepend(inicial).ToList();
        Assert.All(todas, v => Assert.Equal("Tablero", v.GetProperty("tipo").GetString()));
        Assert.All(todas, v =>
        {
            var json = v.GetRawText();
            Assert.DoesNotContain("CENTINELA_TAMALES", json, StringComparison.Ordinal);
            Assert.DoesNotContain("CENTINELA_PONCHE", json, StringComparison.Ordinal);
            Assert.DoesNotContain("comandosPermitidos", json, StringComparison.Ordinal);
            Assert.DoesNotContain("guion", json, StringComparison.Ordinal);
        });
        Assert.Equal(Enumerable.Range(1, todas.Count).Select(i => (long)i), todas.Select(v => v.GetProperty("seq").GetInt64()));
        Assert.All(presentador.Recibidas, v => Assert.Equal("Presentador", v.GetProperty("tipo").GetString()));
    }

    [Fact]
    public async Task A5_conexion_al_hub_con_Origin_ajeno_se_rechaza()
    {
        using var cliente = _fabrica.ClienteSinCookies();

        using var ajeno = new HttpRequestMessage(HttpMethod.Post, "/hub/juego/negotiate?negotiateVersion=1");
        ajeno.Headers.Add("Origin", "http://sitio-malo.example");
        using var rechazo = await cliente.SendAsync(ajeno);

        using var propio = new HttpRequestMessage(HttpMethod.Post, "/hub/juego/negotiate?negotiateVersion=1");
        propio.Headers.Add("Origin", "http://localhost");
        using var aceptado = await cliente.SendAsync(propio);

        Assert.Equal(HttpStatusCode.Forbidden, rechazo.StatusCode);
        Assert.Equal(HttpStatusCode.OK, aceptado.StatusCode);
    }

    [Fact]
    public async Task A5_POST_con_Origin_ajeno_se_rechaza()
    {
        using var cliente = _fabrica.ClienteSinCookies();
        using var solicitud = new HttpRequestMessage(HttpMethod.Post, "/api/sesion")
        {
            Content = System.Net.Http.Json.JsonContent.Create(new { rol = "Staff", pin = FabricaDeJuego.PinStaff }),
        };
        solicitud.Headers.Add("Origin", "http://sitio-malo.example");

        using var respuesta = await cliente.SendAsync(solicitud);

        Assert.Equal(HttpStatusCode.Forbidden, respuesta.StatusCode);
    }

    [Fact]
    public async Task R_PAU_05_tras_reiniciar_la_partida_vuelve_en_pausa_recuperada()
    {
        await using (var staff = await _fabrica.ConectarAsync(_cookieStaff))
        {
            await staff.UnirseAsync(_partidaId, Rol.Staff);
            await staff.EnviarAsync("EmpezarPartida");
            await staff.EnviarAsync("YaRepeti");
        }

        await _fabrica.DisposeAsync(); // "se cae el servidor"

        await using var reiniciada = new FabricaDeJuego(_fabrica.Carpeta);
        var cookie = await reiniciada.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        using var cliente = reiniciada.ClienteSinCookies();
        var actual = JsonDocument.Parse(await cliente.GetStringAsync("/api/partida/actual")).RootElement;
        Assert.Equal(_partidaId, actual.GetProperty("partidaId").GetString());

        await using var otraVez = await reiniciada.ConectarAsync(cookie);
        var vista = await otraVez.UnirseAsync(_partidaId, Rol.Staff);

        var comun = vista.GetProperty("payload").GetProperty("comun");
        Assert.Equal("Control", comun.GetProperty("fase").GetString());
        Assert.Equal("Recuperada", comun.GetProperty("pausa").GetString());
        var resultado = await otraVez.EnviarAsync("Reanudar");
        Assert.True(resultado.GetProperty("aceptado").GetBoolean());
        Assert.Equal(4, resultado.GetProperty("version").GetInt64());
    }

    private static string? Fase(JsonElement sobre) =>
        sobre.GetProperty("payload").GetProperty("comun").GetProperty("fase").GetString();

    private static async Task EsperarAsync(Func<bool> condicion)
    {
        var limite = DateTime.UtcNow.AddSeconds(10);
        while (!condicion() && DateTime.UtcNow < limite)
        {
            await Task.Delay(10);
        }

        Assert.True(condicion());
    }

    public async Task DisposeAsync()
    {
        await _fabrica.DisposeAsync();
        _fabrica.BorrarCarpeta();
    }

    public void Dispose() => _fabrica.Dispose();
}
