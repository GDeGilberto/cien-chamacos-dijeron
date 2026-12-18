using System.Net.Http.Json;
using CienChamacos.Application;
using CienChamacos.Domain;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.DependencyInjection;

namespace CienChamacos.Api.Tests;

/// <summary>R-SAL-13: si se cae el árbitro (red, llamada), su lugar queda guardado para su celular un rato (aquí 3 s);
/// otro celular espera a que se acabe, y si el de antes vuelve, el otro se queda fuera.</summary>
public sealed class GraciaDeTitularTests : IAsyncLifetime, IDisposable
{
    private readonly FabricaDeJuego _fabrica = new()
    {
        UsarMotorReal = true,
        Ajustes = { ["Juego:PlazoDeEntradaSegundos"] = "1", ["Juego:GraciaDeTitularSegundos"] = "3" },
    };

    private string _cookie = "";
    private string _partida = "";

    private ServicioDeSalas Salas => _fabrica.Services.GetRequiredService<ServicioDeSalas>();

    public async Task InitializeAsync()
    {
        var sala = await Salas.AbrirAsync("ana", "Posada", default);
        _cookie = await EntrarAsync(sala.CodigoArbitro);
        _partida = await _fabrica.CrearPartidaAsync(_cookie);
    }

    public async Task DisposeAsync() => await _fabrica.DisposeAsync();

    public void Dispose()
    {
        _fabrica.Dispose();
        _fabrica.BorrarCarpeta();
    }

    [Fact]
    public async Task Si_se_cae_el_titular_su_celular_vuelve_a_entrar_sin_preguntar()
    {
        var antes = await _fabrica.ConectarAsync(_cookie, "celular-uno-aaaa");
        await antes.UnirseAsync(_partida, Rol.Staff);
        await antes.DisposeAsync();
        await Task.Delay(300);
        await using var despues = await _fabrica.ConectarAsync(_cookie, "celular-uno-aaaa");

        await despues.UnirseAsync(_partida, Rol.Staff);
    }

    [Fact]
    public async Task Otro_celular_no_entra_mientras_dura_la_gracia_y_espera_hasta_que_se_acabe()
    {
        var titular = await _fabrica.ConectarAsync(_cookie, "celular-uno-aaaa");
        await titular.UnirseAsync(_partida, Rol.Staff);
        await titular.DisposeAsync();
        await Task.Delay(300);
        await using var nuevo = await _fabrica.ConectarAsync(await EntrarAsync((await Salas.AbrirAsync("ana", "Posada", default)).CodigoArbitro), "celular-dos-bbbb");

        var error = await Assert.ThrowsAsync<HubException>(() => nuevo.UnirseAsync(_partida, Rol.Staff));
        Assert.Contains("Ocupado", error.Message);
        var espera = await nuevo.PedirEntradaAsync(Rol.Staff);
        Assert.Equal("Esperando", espera.GetProperty("estado").GetString());

        Assert.Equal("Vencida", (await nuevo.EsperarEventoAsync("EntradaResuelta", segundos: 8)).GetProperty("resultado").GetString());
        await nuevo.UnirseAsync(_partida, Rol.Staff);
    }

    [Fact]
    public async Task Si_el_de_antes_vuelve_durante_la_gracia_el_que_esperaba_se_queda_fuera()
    {
        var titular = await _fabrica.ConectarAsync(_cookie, "celular-uno-aaaa");
        await titular.UnirseAsync(_partida, Rol.Staff);
        await titular.DisposeAsync();
        await Task.Delay(300);
        await using var nuevo = await _fabrica.ConectarAsync(await EntrarAsync((await Salas.AbrirAsync("ana", "Posada", default)).CodigoArbitro), "celular-dos-bbbb");
        await nuevo.PedirEntradaAsync(Rol.Staff);

        await using var devuelta = await _fabrica.ConectarAsync(_cookie, "celular-uno-aaaa");
        await devuelta.UnirseAsync(_partida, Rol.Staff);

        Assert.Equal("Rechazada", (await nuevo.EsperarEventoAsync("EntradaResuelta")).GetProperty("resultado").GetString());
        await Assert.ThrowsAsync<HubException>(() => nuevo.UnirseAsync(_partida, Rol.Staff));
    }

    [Fact]
    public async Task Pasada_la_gracia_el_rol_queda_libre_para_cualquiera()
    {
        var titular = await _fabrica.ConectarAsync(_cookie, "celular-uno-aaaa");
        await titular.UnirseAsync(_partida, Rol.Staff);
        await titular.DisposeAsync();
        await Task.Delay(3500);
        await using var nuevo = await _fabrica.ConectarAsync(await EntrarAsync((await Salas.AbrirAsync("ana", "Posada", default)).CodigoArbitro), "celular-dos-bbbb");

        await nuevo.UnirseAsync(_partida, Rol.Staff);
    }

    private async Task<string> EntrarAsync(string codigo)
    {
        using var cliente = _fabrica.ClienteSinCookies();
        using var respuesta = await cliente.PostAsJsonAsync("/api/sesion/codigo", new { codigo });
        respuesta.EnsureSuccessStatusCode();
        return respuesta.Headers.GetValues("Set-Cookie").Single(c => c.StartsWith("cc_sesion=", StringComparison.Ordinal)).Split(';')[0];
    }
}
