using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CienChamacos.Api.Partidas;
using CienChamacos.Application;
using CienChamacos.Domain;
using CienChamacos.Infrastructure.Persistencia;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace CienChamacos.Api.Tests;

public sealed class TopeYCaducidadTests : IAsyncLifetime, IDisposable
{
    private readonly FabricaDeJuego _fabrica = new()
    {
        UsarMotorReal = true,
        Ajustes = new() { ["Juego:MaxPartidasActivas"] = "2", ["Juego:CreacionesPorIp"] = "4" },
    };

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync() => await _fabrica.DisposeAsync();

    public void Dispose()
    {
        _fabrica.Dispose();
        _fabrica.BorrarCarpeta();
    }

    [Fact]
    public async Task Con_el_tope_de_partidas_activas_crear_otra_da_429_con_el_motivo()
    {
        var cookie = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        await _fabrica.CrearPartidaAsync(cookie);
        await _fabrica.CrearPartidaAsync(cookie);

        using var respuesta = await CrearAsync(cookie);

        Assert.Equal(HttpStatusCode.TooManyRequests, respuesta.StatusCode);
        var cuerpo = await respuesta.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Contains("demasiadas partidas", cuerpo.GetProperty("error").GetString(), StringComparison.Ordinal);
    }

    [Fact]
    public async Task Dos_creaciones_a_la_vez_no_pasan_del_tope()
    {
        var cookie = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        await _fabrica.CrearPartidaAsync(cookie);

        var respuestas = await Task.WhenAll(CrearAsync(cookie), CrearAsync(cookie), CrearAsync(cookie));

        Assert.Single(respuestas, r => r.StatusCode == HttpStatusCode.Created);
        foreach (var r in respuestas)
        {
            r.Dispose();
        }
    }

    [Fact]
    public async Task La_misma_IP_no_crea_mas_del_limite_en_10_minutos()
    {
        var cookie = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        for (var i = 0; i < 4; i++)
        {
            await EnvejecerAsync(await _fabrica.CrearPartidaAsync(cookie), horas: 13);
            await RevisarAsync();
        }

        using var respuesta = await CrearAsync(cookie);

        Assert.Equal(HttpStatusCode.TooManyRequests, respuesta.StatusCode);
        Assert.True(respuesta.Headers.Contains("Retry-After"));
    }

    [Fact]
    public async Task R_FIN_04_una_partida_sin_comandos_en_12_horas_queda_abandonada()
    {
        var cookie = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        var vieja = await _fabrica.CrearPartidaAsync(cookie);
        var reciente = await _fabrica.CrearPartidaAsync(cookie);
        await EnvejecerAsync(vieja, horas: 13);
        await EnvejecerAsync(reciente, horas: 11);

        await RevisarAsync();

        var servicio = _fabrica.Services.GetRequiredService<IServicioDePartidas>();
        Assert.Equal(Fase.Abandonada, (await servicio.EstadoAsync(vieja, default))!.Fase);
        Assert.Equal(Fase.Preparando, (await servicio.EstadoAsync(reciente, default))!.Fase);
    }

    [Fact]
    public async Task R_FIN_04_un_comando_reciente_mantiene_viva_una_partida_vieja()
    {
        var cookie = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        var id = await _fabrica.CrearPartidaAsync(cookie);
        await EnvejecerAsync(id, horas: 13);
        var servicio = _fabrica.Services.GetRequiredService<IServicioDePartidas>();
        var comando = await servicio.EnviarAsync(id, new CambiarModoManual(true) { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default);
        Assert.True(comando.Aceptado);

        await RevisarAsync();

        Assert.False((await servicio.EstadoAsync(id, default))!.Terminal);
    }

    [Fact]
    public async Task R_FIN_04_el_tope_se_libera_solo_con_las_caducadas()
    {
        var cookie = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        await EnvejecerAsync(await _fabrica.CrearPartidaAsync(cookie), horas: 13);
        await _fabrica.CrearPartidaAsync(cookie);

        using var respuesta = await CrearAsync(cookie);

        Assert.Equal(HttpStatusCode.Created, respuesta.StatusCode);
    }

    private async Task<HttpResponseMessage> CrearAsync(string cookie)
    {
        using var cliente = _fabrica.ClienteSinCookies();
        using var solicitud = new HttpRequestMessage(HttpMethod.Post, "/api/partidas")
        {
            Content = JsonContent.Create(new { equipoA = new { nombre = "Uno" }, equipoB = new { nombre = "Dos" } }),
        };
        solicitud.Headers.Add("Cookie", cookie);
        return await cliente.SendAsync(solicitud);
    }

    private Task RevisarAsync() => _fabrica.Services.GetRequiredService<CaducidadDePartidas>().RevisarAsync(default);

    /// <summary>Mueve al pasado la creación y los eventos de la partida, sin cambiar el reloj del servidor.</summary>
    private async Task EnvejecerAsync(string partidaId, int horas)
    {
        var ms = (long)TimeSpan.FromHours(horas).TotalMilliseconds;
        await using var db = await _fabrica.Services.GetRequiredService<IDbContextFactory<JuegoDbContext>>().CreateDbContextAsync();
        await db.Partidas.Where(p => p.Id == partidaId).ExecuteUpdateAsync(c => c.SetProperty(p => p.CreadaEpochMs, p => p.CreadaEpochMs - ms));
        await db.Eventos.Where(e => e.PartidaId == partidaId).ExecuteUpdateAsync(c => c.SetProperty(e => e.EnEpochMs, e => e.EnEpochMs - ms));
    }
}
