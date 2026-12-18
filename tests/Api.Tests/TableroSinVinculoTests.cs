using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CienChamacos.Domain;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;

namespace CienChamacos.Api.Tests;

/// <summary>Juego:TableroSinVinculo = false (desarrollo y público): sin sesión no se ve el juego de la casa.</summary>
public sealed class TableroSinVinculoTests : IAsyncLifetime, IDisposable
{
    private readonly FabricaDeJuego _apagada = new() { UsarMotorReal = true, Ajustes = new() { ["Juego:TableroSinVinculo"] = "false" } };
    private readonly FabricaDeJuego _encendida = new() { UsarMotorReal = true };

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync()
    {
        await _apagada.DisposeAsync();
        await _encendida.DisposeAsync();
    }

    public void Dispose()
    {
        _apagada.Dispose();
        _apagada.BorrarCarpeta();
        _encendida.Dispose();
        _encendida.BorrarCarpeta();
    }

    [Fact]
    public async Task Apagado_el_tablero_sin_sesion_no_ve_la_partida_ni_entra_al_hub_pero_vinculado_si()
    {
        var cookie = await _apagada.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        var partida = await _apagada.CrearPartidaAsync(cookie);

        using var anonimo = _apagada.CreateDefaultClient();
        Assert.Equal(HttpStatusCode.NotFound, (await anonimo.GetAsync("/api/partida/actual")).StatusCode);
        var estado = await anonimo.GetFromJsonAsync<JsonElement>("/api/vinculos/estado");
        Assert.False(estado.GetProperty("tableroLibre").GetBoolean());

        await using var sinVinculo = await _apagada.ConectarAsync();
        var error = await Assert.ThrowsAsync<HubException>(() => sinVinculo.Conexion.InvokeAsync<JsonElement>("Unirse", partida, "Tablero"));
        Assert.Contains("NoPermitido", error.Message, StringComparison.Ordinal);

        using var conSesion = new HttpRequestMessage(HttpMethod.Get, "/api/partida/actual");
        conSesion.Headers.Add("Cookie", cookie);
        Assert.Equal(HttpStatusCode.OK, (await anonimo.SendAsync(conSesion)).StatusCode);
    }

    [Fact]
    public async Task Encendido_por_defecto_todo_sigue_como_hoy()
    {
        var cookie = await _encendida.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        var partida = await _encendida.CrearPartidaAsync(cookie);

        using var anonimo = _encendida.CreateDefaultClient();
        Assert.Equal(HttpStatusCode.OK, (await anonimo.GetAsync("/api/partida/actual")).StatusCode);
        await using var tablero = await _encendida.ConectarAsync();
        await tablero.Conexion.InvokeAsync<JsonElement>("Unirse", partida, "Tablero");
    }
}
