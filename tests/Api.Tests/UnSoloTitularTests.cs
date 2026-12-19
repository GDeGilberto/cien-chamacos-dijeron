using System.Net.Http.Json;
using CienChamacos.Application;
using CienChamacos.Domain;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;

namespace CienChamacos.Api.Tests;

/// <summary>R-SAL-13: un solo árbitro y un solo presentador por sala. Quien llega a un rol ocupado pide entrar; el que está decide
/// o, sin respuesta en el plazo (aquí 1 s), entra el nuevo. El mismo celular entra sin preguntar.</summary>
public sealed class UnSoloTitularTests : IAsyncLifetime, IDisposable
{
    private readonly FabricaDeJuego _fabrica = new() { UsarMotorReal = true, Ajustes = { ["Juego:PlazoDeEntradaSegundos"] = "1" } };
    private string _cookieArbitro = "";
    private string _cookiePresentador = "";
    private string _partida = "";

    private ServicioDeSalas Salas => _fabrica.Services.GetRequiredService<ServicioDeSalas>();

    public async Task InitializeAsync()
    {
        var sala = await Salas.AbrirAsync("ana", "Posada", default);
        _cookieArbitro = await EntrarAsync(sala.CodigoArbitro);
        _cookiePresentador = await EntrarAsync(sala.CodigoPresentador);
        _partida = await _fabrica.CrearPartidaAsync(_cookieArbitro);
    }

    public async Task DisposeAsync() => await _fabrica.DisposeAsync();

    public void Dispose()
    {
        _fabrica.Dispose();
        _fabrica.BorrarCarpeta();
    }

    [Fact]
    public async Task Con_el_rol_ocupado_otro_celular_no_entra_sin_preguntar()
    {
        await using var primero = await _fabrica.ConectarAsync(_cookieArbitro, "celular-uno-aaaa");
        await primero.UnirseAsync(_partida, Rol.Staff);
        await using var segundo = await _fabrica.ConectarAsync(await NuevaCookieAsync(), "celular-dos-bbbb");

        var error = await Assert.ThrowsAsync<HubException>(() => segundo.UnirseAsync(_partida, Rol.Staff));

        Assert.Contains("Ocupado", error.Message);
    }

    [Fact]
    public async Task El_mismo_celular_entra_sin_preguntar_y_su_conexion_anterior_se_corta()
    {
        await using var antes = await _fabrica.ConectarAsync(_cookieArbitro, "celular-uno-aaaa");
        await antes.UnirseAsync(_partida, Rol.Staff);
        await using var despues = await _fabrica.ConectarAsync(_cookieArbitro, "celular-uno-aaaa");

        await despues.UnirseAsync(_partida, Rol.Staff);

        await EsperarAsync(() => antes.Conexion.State == HubConnectionState.Disconnected);
        Assert.Equal(HubConnectionState.Connected, despues.Conexion.State);
    }

    [Fact]
    public async Task Si_el_titular_no_permite_el_otro_celular_sigue_fuera()
    {
        await using var titular = await _fabrica.ConectarAsync(_cookieArbitro, "celular-uno-aaaa");
        await titular.UnirseAsync(_partida, Rol.Staff);
        await using var nuevo = await _fabrica.ConectarAsync(await NuevaCookieAsync(), "celular-dos-bbbb");

        var espera = await nuevo.PedirEntradaAsync(Rol.Staff);
        Assert.Equal("Esperando", espera.GetProperty("estado").GetString());
        Assert.Equal("Staff", (await titular.EsperarEventoAsync("SolicitudDeEntrada")).GetProperty("rol").GetString());
        Assert.True(await titular.ResponderEntradaAsync(false));

        Assert.Equal("Rechazada", (await nuevo.EsperarEventoAsync("EntradaResuelta")).GetProperty("resultado").GetString());
        await Assert.ThrowsAsync<HubException>(() => nuevo.UnirseAsync(_partida, Rol.Staff));
        Assert.Equal(HubConnectionState.Connected, titular.Conexion.State);
    }

    [Fact]
    public async Task Si_el_titular_permite_entra_el_nuevo_y_el_titular_sale_avisado()
    {
        await using var titular = await _fabrica.ConectarAsync(_cookieArbitro, "celular-uno-aaaa");
        await titular.UnirseAsync(_partida, Rol.Staff);
        await using var nuevo = await _fabrica.ConectarAsync(await NuevaCookieAsync(), "celular-dos-bbbb");
        await nuevo.PedirEntradaAsync(Rol.Staff);
        await titular.EsperarEventoAsync("SolicitudDeEntrada");

        Assert.True(await titular.ResponderEntradaAsync(true));

        Assert.Equal("Permitida", (await nuevo.EsperarEventoAsync("EntradaResuelta")).GetProperty("resultado").GetString());
        await titular.EsperarEventoAsync("Desplazado");
        await EsperarAsync(() => titular.Conexion.State == HubConnectionState.Disconnected);
        Assert.Equal("Staff", (await nuevo.UnirseAsync(_partida, Rol.Staff)).GetProperty("tipo").GetString());
    }

    [Fact]
    public async Task El_titular_de_la_sala_manda_comandos_con_normalidad()
    {
        await using var titular = await _fabrica.ConectarAsync(_cookieArbitro, "celular-uno-aaaa");
        await titular.UnirseAsync(_partida, Rol.Staff);

        var resultado = await titular.EnviarAsync("EmpezarPartida", turnoId: await TurnoAsync());

        Assert.True(resultado.GetProperty("aceptado").GetBoolean(), resultado.GetRawText());
    }

    [Fact]
    public async Task Un_comando_del_desplazado_se_rechaza_aunque_su_conexion_siga_abierta_y_el_nuevo_si_puede()
    {
        await using var titular = await _fabrica.ConectarAsync(_cookieArbitro, "celular-uno-aaaa");
        await titular.UnirseAsync(_partida, Rol.Staff);
        await using var nuevo = await _fabrica.ConectarAsync(await NuevaCookieAsync(), "celular-dos-bbbb");
        await nuevo.PedirEntradaAsync(Rol.Staff);
        await titular.EsperarEventoAsync("SolicitudDeEntrada");
        Assert.True(await titular.ResponderEntradaAsync(true));
        await titular.EsperarEventoAsync("Desplazado");

        // Su conexión se corta unos 300 ms después del aviso: en ese rato ya no es el titular.
        var resultado = await titular.EnviarAsync("EmpezarPartida", turnoId: await TurnoAsync());

        Assert.False(resultado.GetProperty("aceptado").GetBoolean());
        Assert.Equal("NoPermitido", resultado.GetProperty("rechazo").GetProperty("codigo").GetString());
        await nuevo.UnirseAsync(_partida, Rol.Staff);
        var delNuevo = await nuevo.EnviarAsync("EmpezarPartida", turnoId: await TurnoAsync());
        Assert.True(delNuevo.GetProperty("aceptado").GetBoolean(), delNuevo.GetRawText());
    }

    [Fact]
    public async Task Si_el_titular_no_responde_en_el_plazo_entra_el_nuevo()
    {
        await using var titular = await _fabrica.ConectarAsync(_cookieArbitro, "celular-uno-aaaa");
        await titular.UnirseAsync(_partida, Rol.Staff);
        await using var nuevo = await _fabrica.ConectarAsync(await NuevaCookieAsync(), "celular-dos-bbbb");

        await nuevo.PedirEntradaAsync(Rol.Staff);

        Assert.Equal("Vencida", (await nuevo.EsperarEventoAsync("EntradaResuelta")).GetProperty("resultado").GetString());
        await titular.EsperarEventoAsync("Desplazado");
        await EsperarAsync(() => titular.Conexion.State == HubConnectionState.Disconnected);
        await nuevo.UnirseAsync(_partida, Rol.Staff);
    }

    [Fact]
    public async Task Si_el_titular_se_cae_mientras_se_espera_el_nuevo_entra_sin_esperar_el_plazo()
    {
        var titular = await _fabrica.ConectarAsync(_cookieArbitro, "celular-uno-aaaa");
        await titular.UnirseAsync(_partida, Rol.Staff);
        await using var nuevo = await _fabrica.ConectarAsync(await NuevaCookieAsync(), "celular-dos-bbbb");
        await nuevo.PedirEntradaAsync(Rol.Staff);

        await titular.DisposeAsync();

        Assert.Equal("Vencida", (await nuevo.EsperarEventoAsync("EntradaResuelta", segundos: 5)).GetProperty("resultado").GetString());
        await nuevo.UnirseAsync(_partida, Rol.Staff);
    }

    [Fact]
    public async Task Si_el_que_espera_cancela_al_titular_se_le_quita_el_aviso_y_nadie_entra()
    {
        await using var titular = await _fabrica.ConectarAsync(_cookieArbitro, "celular-uno-aaaa");
        await titular.UnirseAsync(_partida, Rol.Staff);
        await using var nuevo = await _fabrica.ConectarAsync(await NuevaCookieAsync(), "celular-dos-bbbb");
        await nuevo.PedirEntradaAsync(Rol.Staff);
        await titular.EsperarEventoAsync("SolicitudDeEntrada");

        await nuevo.CancelarEntradaAsync();

        await titular.EsperarEventoAsync("SolicitudCancelada");
        await Task.Delay(TimeSpan.FromMilliseconds(1500));
        Assert.False(nuevo.LlegoEvento("EntradaResuelta"));
        await Assert.ThrowsAsync<HubException>(() => nuevo.UnirseAsync(_partida, Rol.Staff));
    }

    [Fact]
    public async Task Un_tercer_celular_no_pisa_la_espera_de_otro()
    {
        await using var titular = await _fabrica.ConectarAsync(_cookieArbitro, "celular-uno-aaaa");
        await titular.UnirseAsync(_partida, Rol.Staff);
        await using var dos = await _fabrica.ConectarAsync(await NuevaCookieAsync(), "celular-dos-bbbb");
        await using var tres = await _fabrica.ConectarAsync(await NuevaCookieAsync(), "celular-tres-cccc");

        await dos.PedirEntradaAsync(Rol.Staff);
        var respuesta = await tres.PedirEntradaAsync(Rol.Staff);

        Assert.Equal("Ocupado", respuesta.GetProperty("estado").GetString());
    }

    [Fact]
    public async Task Pedir_entrada_a_un_rol_libre_dice_que_ya_puede_entrar()
    {
        await using var solo = await _fabrica.ConectarAsync(_cookieArbitro, "celular-uno-aaaa");

        var respuesta = await solo.PedirEntradaAsync(Rol.Staff);

        Assert.Equal("Libre", respuesta.GetProperty("estado").GetString());
    }

    [Fact]
    public async Task El_arbitro_y_el_presentador_son_cada_uno_su_puesto()
    {
        await using var arbitro = await _fabrica.ConectarAsync(_cookieArbitro, "celular-uno-aaaa");
        await using var presentador = await _fabrica.ConectarAsync(_cookiePresentador, "celular-dos-bbbb");
        await arbitro.UnirseAsync(_partida, Rol.Staff);
        await presentador.UnirseAsync(_partida, Rol.Presentador);

        await using var otroPresentador = await _fabrica.ConectarAsync(await NuevaCookieAsync(Presentador: true), "celular-tres-cccc");
        var error = await Assert.ThrowsAsync<HubException>(() => otroPresentador.UnirseAsync(_partida, Rol.Presentador));

        Assert.Contains("Ocupado", error.Message);
        Assert.Equal(HubConnectionState.Connected, arbitro.Conexion.State);
    }

    [Fact]
    public async Task La_pantalla_grande_y_el_pin_no_se_cuentan_como_otro_titular()
    {
        await using var arbitro = await _fabrica.ConectarAsync(_cookieArbitro, "celular-uno-aaaa");
        await arbitro.UnirseAsync(_partida, Rol.Staff);
        await using var pantalla = await _fabrica.ConectarAsync(_cookieArbitro, "pantalla-tele-aaaa");

        await pantalla.UnirseAsync(_partida, Rol.Tablero);

        Assert.Equal(HubConnectionState.Connected, arbitro.Conexion.State);
    }

    [Fact]
    public async Task R_SAL_15_La_pantalla_nueva_reemplaza_a_la_anterior_y_la_anterior_sale_avisada()
    {
        await using var vieja = await _fabrica.ConectarAsync(_cookieArbitro, "pantalla-tele-aaaa");
        await vieja.UnirseAsync(_partida, Rol.Tablero);
        await using var nueva = await _fabrica.ConectarAsync(_cookieArbitro, "pantalla-tele-bbbb");

        await nueva.UnirseAsync(_partida, Rol.Tablero);

        var aviso = await vieja.EsperarEventoAsync("Desplazado");
        Assert.Equal("Pantalla", aviso.GetProperty("motivo").GetString());
        await EsperarAsync(() => vieja.Conexion.State == HubConnectionState.Disconnected);
        Assert.Equal(HubConnectionState.Connected, nueva.Conexion.State);
    }

    [Fact]
    public async Task R_SAL_15_Reemplazar_la_pantalla_no_toca_al_arbitro_ni_al_presentador()
    {
        await using var arbitro = await _fabrica.ConectarAsync(_cookieArbitro, "celular-uno-aaaa");
        await arbitro.UnirseAsync(_partida, Rol.Staff);
        await using var presentador = await _fabrica.ConectarAsync(_cookiePresentador, "celular-tres-cccc");
        await presentador.UnirseAsync(_partida, Rol.Presentador);
        await using var vieja = await _fabrica.ConectarAsync(_cookieArbitro, "pantalla-tele-aaaa");
        await vieja.UnirseAsync(_partida, Rol.Tablero);
        await using var nueva = await _fabrica.ConectarAsync(_cookieArbitro, "pantalla-tele-bbbb");

        await nueva.UnirseAsync(_partida, Rol.Tablero);

        await EsperarAsync(() => vieja.Conexion.State == HubConnectionState.Disconnected);
        Assert.Equal(HubConnectionState.Connected, arbitro.Conexion.State);
        Assert.Equal(HubConnectionState.Connected, presentador.Conexion.State);
    }

    [Fact]
    public async Task R_SAL_15_La_pantalla_de_otra_sala_no_se_reemplaza()
    {
        var otraSala = await Salas.AbrirAsync("beto", "Otra posada", default);
        var cookieOtra = await EntrarAsync(otraSala.CodigoArbitro);
        var partidaOtra = await _fabrica.CrearPartidaAsync(cookieOtra);
        await using var deOtra = await _fabrica.ConectarAsync(cookieOtra, "pantalla-otra-aaaa");
        await deOtra.UnirseAsync(partidaOtra, Rol.Tablero);
        await using var nuestra = await _fabrica.ConectarAsync(_cookieArbitro, "pantalla-tele-aaaa");

        await nuestra.UnirseAsync(_partida, Rol.Tablero);
        await Task.Delay(600);

        Assert.Equal(HubConnectionState.Connected, deOtra.Conexion.State);
        Assert.Equal(HubConnectionState.Connected, nuestra.Conexion.State);
    }

    /// <summary>El motor real pide el <c>turnoId</c> vigente de la partida con cada comando del árbitro.</summary>
    private async Task<long> TurnoAsync() =>
        (await _fabrica.Services.GetRequiredService<IServicioDePartidas>().EstadoAsync(_partida, default))!.TurnoId;

    private async Task<string> NuevaCookieAsync(bool Presentador = false)
    {
        var sala = (await Salas.AbrirAsync("ana", "Posada", default));
        return await EntrarAsync(Presentador ? sala.CodigoPresentador : sala.CodigoArbitro);
    }

    private async Task<string> EntrarAsync(string codigo)
    {
        using var cliente = _fabrica.ClienteSinCookies();
        using var respuesta = await cliente.PostAsJsonAsync("/api/sesion/codigo", new { codigo });
        respuesta.EnsureSuccessStatusCode();
        return respuesta.Headers.GetValues("Set-Cookie").Single(c => c.StartsWith("cc_sesion=", StringComparison.Ordinal)).Split(';')[0];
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
}
