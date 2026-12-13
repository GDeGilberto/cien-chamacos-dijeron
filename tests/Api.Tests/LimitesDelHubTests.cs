using CienChamacos.Domain;
using Microsoft.AspNetCore.SignalR;

namespace CienChamacos.Api.Tests;

public sealed class LimitesDelHubTests : IAsyncLifetime, IDisposable
{
    private readonly FabricaDeJuego _fabrica = new()
    {
        Ajustes = new() { ["Juego:MaxConexionesPorIp"] = "2", ["Juego:LlamadasPorConexion"] = "3" },
    };

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync() => await _fabrica.DisposeAsync();

    public void Dispose()
    {
        _fabrica.Dispose();
        _fabrica.BorrarCarpeta();
    }

    [Fact]
    public async Task Pasado_el_tope_de_conexiones_por_IP_la_siguiente_no_puede_usar_el_hub()
    {
        var id = await CrearPartidaAsync();
        await using var una = await _fabrica.ConectarAsync();
        await using var dos = await _fabrica.ConectarAsync();
        await una.UnirseAsync(id, Rol.Tablero);
        await dos.UnirseAsync(id, Rol.Tablero);

        await using var tres = await _fabrica.ConectarAsync();

        await Assert.ThrowsAnyAsync<Exception>(() => tres.UnirseAsync(id, Rol.Tablero));
    }

    [Fact]
    public async Task Al_cerrarse_una_conexion_queda_libre_su_lugar()
    {
        var id = await CrearPartidaAsync();
        await using var una = await _fabrica.ConectarAsync();
        await using (var dos = await _fabrica.ConectarAsync())
        {
            await dos.UnirseAsync(id, Rol.Tablero);
        }

        // El servidor se entera del cierre un poco después que el cliente.
        for (var intento = 1; ; intento++)
        {
            await using var otra = await _fabrica.ConectarAsync();
            try
            {
                await otra.UnirseAsync(id, Rol.Tablero);
                return;
            }
            catch (Exception) when (intento < 50)
            {
                await Task.Delay(100);
            }
        }
    }

    [Fact]
    public async Task Demasiadas_llamadas_seguidas_se_rechazan_sin_cortar_la_conexion()
    {
        var id = await CrearPartidaAsync();
        await using var tablero = await _fabrica.ConectarAsync();
        for (var i = 0; i < 3; i++)
        {
            await tablero.UnirseAsync(id, Rol.Tablero);
        }

        var error = await Assert.ThrowsAsync<HubException>(() => tablero.UnirseAsync(id, Rol.Tablero));

        Assert.Contains("Limitado", error.Message, StringComparison.Ordinal);
        Assert.Equal(Microsoft.AspNetCore.SignalR.Client.HubConnectionState.Connected, tablero.Conexion.State);
    }

    [Fact]
    public async Task Un_mensaje_enorme_no_se_acepta()
    {
        await using var tablero = await _fabrica.ConectarAsync();

        await Assert.ThrowsAnyAsync<Exception>(() => tablero.UnirseAsync(new string('x', 20_000), Rol.Tablero));
    }

    private async Task<string> CrearPartidaAsync() =>
        await _fabrica.CrearPartidaAsync(await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff));
}
