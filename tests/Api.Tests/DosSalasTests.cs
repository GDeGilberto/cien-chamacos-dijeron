using System.Net.Http.Json;
using System.Text.Json;
using CienChamacos.Application;
using CienChamacos.Domain;
using Microsoft.Extensions.DependencyInjection;

namespace CienChamacos.Api.Tests;

/// <summary>
/// Dos salas jugando AL MISMO TIEMPO en un servidor real (motor real, SignalR): lo que pasa en una no debe llegar a los
/// tableros ni al árbitro de la otra (R-SAL-06). <see cref="EntrarConCodigoTests"/> cubre que una sala no pueda entrar a
/// la partida de otra; aquí se prueba el flujo a la inversa: cada sala avanza sola y la otra no se entera.
/// </summary>
public sealed class DosSalasTests : IAsyncLifetime, IDisposable
{
    private static readonly TimeSpan EsperaParaSilencio = TimeSpan.FromMilliseconds(700);

    private readonly FabricaDeJuego _fabrica = new() { UsarMotorReal = true };

    private ServicioDeSalas Salas => _fabrica.Services.GetRequiredService<ServicioDeSalas>();

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync() => await _fabrica.DisposeAsync();

    public void Dispose()
    {
        _fabrica.Dispose();
        _fabrica.BorrarCarpeta();
    }

    [Fact]
    public async Task Cada_sala_avanza_sola_y_la_otra_no_recibe_nada()
    {
        var ana = await Salas.AbrirAsync("ana", "Posada", default);
        var beto = await Salas.AbrirAsync("beto", "Fiesta", default);
        var cookieAna = await EntrarAsync(ana.CodigoArbitro);
        var cookieBeto = await EntrarAsync(beto.CodigoArbitro);
        var partidaAna = await _fabrica.CrearPartidaAsync(cookieAna);
        var partidaBeto = await _fabrica.CrearPartidaAsync(cookieBeto);
        Assert.NotEqual(partidaAna, partidaBeto);

        await using var arbitroAna = await _fabrica.ConectarAsync(cookieAna);
        await using var tableroAna = await _fabrica.ConectarAsync(cookieAna);
        await using var arbitroBeto = await _fabrica.ConectarAsync(cookieBeto);
        await using var tableroBeto = await _fabrica.ConectarAsync(cookieBeto);
        Assert.Equal("Preparando", Fase(await arbitroAna.UnirseAsync(partidaAna, Rol.Staff)));
        Assert.Equal("Preparando", Fase(await tableroAna.UnirseAsync(partidaAna, Rol.Tablero)));
        Assert.Equal("Preparando", Fase(await arbitroBeto.UnirseAsync(partidaBeto, Rol.Staff)));
        Assert.Equal("Preparando", Fase(await tableroBeto.UnirseAsync(partidaBeto, Rol.Tablero)));

        // Ana empieza: su tablero lo ve. Nada de lo que reciba Beto (árbitro y tablero) es de la partida de Ana ni
        // trae una ronda empezada: él no ha empezado. (No se cuentan vistas: el hub puede publicar una extra tras Unirse.)
        await EmpezarAsync(arbitroAna, partidaAna);
        await tableroAna.EsperarVistaAsync(v => Empezada(v));
        await Task.Delay(EsperaParaSilencio);
        SoloDe(partidaBeto, arbitroBeto, tableroBeto);
        Assert.DoesNotContain(arbitroBeto.Recibidas.Concat(tableroBeto.Recibidas), Empezada);
        Assert.Empty(arbitroBeto.Avisos);

        // Beto empieza: lo de Ana sigue siendo solo de Ana.
        await EmpezarAsync(arbitroBeto, partidaBeto);
        await tableroBeto.EsperarVistaAsync(v => Empezada(v));
        await Task.Delay(EsperaParaSilencio);
        SoloDe(partidaAna, arbitroAna, tableroAna);
        SoloDe(partidaBeto, arbitroBeto, tableroBeto);
        Assert.Contains(tableroAna.Recibidas, Empezada);
        Assert.Contains(tableroBeto.Recibidas, Empezada);
    }

    [Fact]
    public async Task Los_comandos_de_las_dos_salas_a_la_vez_no_se_cruzan()
    {
        var ana = await Salas.AbrirAsync("ana", "Posada", default);
        var beto = await Salas.AbrirAsync("beto", "Fiesta", default);
        var cookieAna = await EntrarAsync(ana.CodigoArbitro);
        var cookieBeto = await EntrarAsync(beto.CodigoArbitro);
        var partidaAna = await _fabrica.CrearPartidaAsync(cookieAna);
        var partidaBeto = await _fabrica.CrearPartidaAsync(cookieBeto);

        await using var arbitroAna = await _fabrica.ConectarAsync(cookieAna);
        await using var tableroAna = await _fabrica.ConectarAsync(cookieAna);
        await using var arbitroBeto = await _fabrica.ConectarAsync(cookieBeto);
        await using var tableroBeto = await _fabrica.ConectarAsync(cookieBeto);
        await arbitroAna.UnirseAsync(partidaAna, Rol.Staff);
        await tableroAna.UnirseAsync(partidaAna, Rol.Tablero);
        await arbitroBeto.UnirseAsync(partidaBeto, Rol.Staff);
        await tableroBeto.UnirseAsync(partidaBeto, Rol.Tablero);

        // Las dos salas empiezan en el mismo instante.
        await Task.WhenAll(EmpezarAsync(arbitroAna, partidaAna), EmpezarAsync(arbitroBeto, partidaBeto));
        var vistaAna = await tableroAna.EsperarVistaAsync(v => Empezada(v));
        var vistaBeto = await tableroBeto.EsperarVistaAsync(v => Empezada(v));

        // Cada tablero recibió su cambio y solo vistas de su propia partida, nunca las de la otra sala.
        await Task.Delay(EsperaParaSilencio);
        Assert.Equal(partidaAna, Partida(vistaAna));
        Assert.Equal(partidaBeto, Partida(vistaBeto));
        SoloDe(partidaAna, arbitroAna, tableroAna);
        SoloDe(partidaBeto, arbitroBeto, tableroBeto);
    }

    private static void SoloDe(string partidaId, params Pantalla[] pantallas)
    {
        foreach (var pantalla in pantallas)
        {
            Assert.All(pantalla.Recibidas, v => Assert.Equal(partidaId, Partida(v)));
        }
    }

    private static string? Fase(JsonElement vista) =>
        vista.GetProperty("payload").GetProperty("comun").GetProperty("fase").GetString();

    /// <summary>El motor real pide el <c>turnoId</c> vigente de la partida con cada comando del árbitro.</summary>
    private async Task EmpezarAsync(Pantalla arbitro, string partidaId)
    {
        var turno = (await _fabrica.Services.GetRequiredService<IServicioDePartidas>().EstadoAsync(partidaId, default))!.TurnoId;
        var resultado = await arbitro.EnviarAsync("EmpezarPartida", turnoId: turno);
        Assert.True(resultado.GetProperty("aceptado").GetBoolean(), resultado.GetRawText());
    }

    /// <summary>Con el motor real, EMPEZAR no cambia la fase: llena la ronda (de <c>null</c> a «ronda 0 de 4»).</summary>
    private static bool Empezada(JsonElement vista) =>
        vista.GetProperty("payload").GetProperty("comun").GetProperty("ronda").ValueKind != JsonValueKind.Null;

    private static string Partida(JsonElement vista) =>
        vista.GetProperty("payload").GetProperty("comun").GetProperty("partidaId").GetString()!;

    private static long Seq(JsonElement vista) => vista.GetProperty("seq").GetInt64();

    private async Task<string> EntrarAsync(string codigo)
    {
        using var cliente = _fabrica.ClienteSinCookies();
        using var respuesta = await cliente.PostAsJsonAsync("/api/sesion/codigo", new { codigo });
        respuesta.EnsureSuccessStatusCode();
        return respuesta.Headers.GetValues("Set-Cookie").Single(c => c.StartsWith("cc_sesion=", StringComparison.Ordinal)).Split(';')[0];
    }
}
