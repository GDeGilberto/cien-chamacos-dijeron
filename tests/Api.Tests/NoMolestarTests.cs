using System.Net.Http.Json;
using System.Text.Json;
using CienChamacos.Application;
using CienChamacos.Domain;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;

namespace CienChamacos.Api.Tests;

/// <summary>R-SAL-16: «No molestar 10 min». El titular lo activa; mientras dura, quien pide entrar a su rol recibe <c>NoAtiende</c>
/// y al titular no le llega ningún aviso. Aquí dura 3 s para poder probar que vence.</summary>
public sealed class NoMolestarTests : IAsyncLifetime, IDisposable
{
    private readonly FabricaDeJuego _fabrica = new() { UsarMotorReal = true, Ajustes = { ["Juego:PlazoDeEntradaSegundos"] = "1", ["Juego:NoMolestarSegundos"] = "3" } };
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
    public async Task Con_no_molestar_quien_pide_entrar_recibe_NoAtiende_y_el_titular_no_recibe_aviso()
    {
        await using var titular = await _fabrica.ConectarAsync(_cookieArbitro, "celular-uno-aaaa");
        await titular.UnirseAsync(_partida, Rol.Staff);
        var activo = await titular.NoMolestarAsync(Rol.Staff, true);
        Assert.True(activo.GetProperty("activo").GetBoolean());
        await using var nuevo = await _fabrica.ConectarAsync(await NuevaCookieAsync(), "celular-dos-bbbb");

        var respuesta = await nuevo.PedirEntradaAsync(Rol.Staff);

        Assert.Equal("NoAtiende", respuesta.GetProperty("estado").GetString());
        Assert.NotEqual(JsonValueKind.Null, respuesta.GetProperty("vence").ValueKind);
        await Task.Delay(1500);
        Assert.False(titular.LlegoEvento("SolicitudDeEntrada"));
        Assert.False(nuevo.LlegoEvento("EntradaResuelta"));
        Assert.Equal(HubConnectionState.Connected, titular.Conexion.State);
    }

    [Fact]
    public async Task Apagar_no_molestar_vuelve_a_avisar()
    {
        await using var titular = await _fabrica.ConectarAsync(_cookieArbitro, "celular-uno-aaaa");
        await titular.UnirseAsync(_partida, Rol.Staff);
        await titular.NoMolestarAsync(Rol.Staff, true);
        var apagado = await titular.NoMolestarAsync(Rol.Staff, false);
        Assert.False(apagado.GetProperty("activo").GetBoolean());
        await using var nuevo = await _fabrica.ConectarAsync(await NuevaCookieAsync(), "celular-dos-bbbb");

        var respuesta = await nuevo.PedirEntradaAsync(Rol.Staff);

        Assert.Equal("Esperando", respuesta.GetProperty("estado").GetString());
        Assert.Equal("Staff", (await titular.EsperarEventoAsync("SolicitudDeEntrada")).GetProperty("rol").GetString());
    }

    [Fact]
    public async Task No_molestar_vence_solo()
    {
        await using var titular = await _fabrica.ConectarAsync(_cookieArbitro, "celular-uno-aaaa");
        await titular.UnirseAsync(_partida, Rol.Staff);
        await titular.NoMolestarAsync(Rol.Staff, true);
        await Task.Delay(TimeSpan.FromSeconds(3.5));
        await using var nuevo = await _fabrica.ConectarAsync(await NuevaCookieAsync(), "celular-dos-bbbb");

        var respuesta = await nuevo.PedirEntradaAsync(Rol.Staff);

        Assert.Equal("Esperando", respuesta.GetProperty("estado").GetString());
    }

    [Fact]
    public async Task Solo_el_titular_puede_activarlo()
    {
        await using var titular = await _fabrica.ConectarAsync(_cookieArbitro, "celular-uno-aaaa");
        await titular.UnirseAsync(_partida, Rol.Staff);
        await using var otro = await _fabrica.ConectarAsync(await NuevaCookieAsync(), "celular-dos-bbbb");

        var error = await Assert.ThrowsAsync<HubException>(() => otro.NoMolestarAsync(Rol.Staff, true));

        Assert.Contains("NoPermitido", error.Message);
        var respuesta = await otro.PedirEntradaAsync(Rol.Staff);
        Assert.Equal("Esperando", respuesta.GetProperty("estado").GetString());
    }

    [Fact]
    public async Task Es_por_rol_el_del_arbitro_no_afecta_al_presentador()
    {
        await using var arbitro = await _fabrica.ConectarAsync(_cookieArbitro, "celular-uno-aaaa");
        await arbitro.UnirseAsync(_partida, Rol.Staff);
        await using var presentador = await _fabrica.ConectarAsync(_cookiePresentador, "celular-tres-cccc");
        await presentador.UnirseAsync(_partida, Rol.Presentador);
        await arbitro.NoMolestarAsync(Rol.Staff, true);
        await using var otroPresentador = await _fabrica.ConectarAsync(await NuevaCookieAsync(presentador: true), "celular-cuatro-dddd");

        var respuesta = await otroPresentador.PedirEntradaAsync(Rol.Presentador);

        Assert.Equal("Esperando", respuesta.GetProperty("estado").GetString());
    }

    [Fact]
    public async Task Si_el_titular_sale_y_vuelve_no_molestar_empieza_apagado()
    {
        var titular = await _fabrica.ConectarAsync(_cookieArbitro, "celular-uno-aaaa");
        await titular.UnirseAsync(_partida, Rol.Staff);
        await titular.NoMolestarAsync(Rol.Staff, true);
        await titular.DisposeAsync();
        await using var vuelve = await _fabrica.ConectarAsync(_cookieArbitro, "celular-uno-aaaa");
        await vuelve.UnirseAsync(_partida, Rol.Staff);
        await using var nuevo = await _fabrica.ConectarAsync(await NuevaCookieAsync(), "celular-dos-bbbb");

        var respuesta = await nuevo.PedirEntradaAsync(Rol.Staff);

        Assert.Equal("Esperando", respuesta.GetProperty("estado").GetString());
    }

    [Fact]
    public async Task Si_el_mismo_celular_recarga_con_la_conexion_vieja_abierta_no_molestar_empieza_apagado()
    {
        await using var antes = await _fabrica.ConectarAsync(_cookieArbitro, "celular-uno-aaaa");
        await antes.UnirseAsync(_partida, Rol.Staff);
        await antes.NoMolestarAsync(Rol.Staff, true);
        await using var despues = await _fabrica.ConectarAsync(_cookieArbitro, "celular-uno-aaaa");
        await despues.UnirseAsync(_partida, Rol.Staff);
        await using var nuevo = await _fabrica.ConectarAsync(await NuevaCookieAsync(), "celular-dos-bbbb");

        var respuesta = await nuevo.PedirEntradaAsync(Rol.Staff);

        Assert.Equal("Esperando", respuesta.GetProperty("estado").GetString());
    }

    private async Task<string> NuevaCookieAsync(bool presentador = false)
    {
        var sala = await Salas.AbrirAsync("ana", "Posada", default);
        return await EntrarAsync(presentador ? sala.CodigoPresentador : sala.CodigoArbitro);
    }

    private async Task<string> EntrarAsync(string codigo)
    {
        using var cliente = _fabrica.ClienteSinCookies();
        using var respuesta = await cliente.PostAsJsonAsync("/api/sesion/codigo", new { codigo });
        respuesta.EnsureSuccessStatusCode();
        return respuesta.Headers.GetValues("Set-Cookie").Single(c => c.StartsWith("cc_sesion=", StringComparison.Ordinal)).Split(';')[0];
    }
}
