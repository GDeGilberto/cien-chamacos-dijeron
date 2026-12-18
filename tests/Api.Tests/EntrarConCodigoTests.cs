using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CienChamacos.Application;
using CienChamacos.Domain;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;

namespace CienChamacos.Api.Tests;

public sealed class EntrarConCodigoTests : IAsyncLifetime, IDisposable
{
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
    public async Task R_SAL_05_el_codigo_abre_la_sesion_con_su_rol_y_tras_10_fallos_se_bloquea()
    {
        var sala = await Salas.AbrirAsync("ana", "Posada", default);

        using var bueno = await CanjearAsync(sala.CodigoPresentador);
        Assert.Equal("Presentador", (await bueno.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("rol").GetString());

        for (var i = 0; i < 10; i++)
        {
            using var malo = await CanjearAsync("ZZZZZZ");
            Assert.Equal(HttpStatusCode.Unauthorized, malo.StatusCode);
        }

        using var bloqueado = await CanjearAsync(sala.CodigoArbitro);
        Assert.Equal(HttpStatusCode.TooManyRequests, bloqueado.StatusCode);
    }

    [Fact]
    public async Task R_SAL_06_cada_sala_ve_y_toca_solo_sus_partidas()
    {
        var ana = await Salas.AbrirAsync("ana", "Posada", default);
        var beto = await Salas.AbrirAsync("beto", "Fiesta", default);
        var cookieAna = await EntrarAsync(ana.CodigoArbitro);
        var cookieBeto = await EntrarAsync(beto.CodigoArbitro);
        var cookieCasa = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);

        var deAna = await _fabrica.CrearPartidaAsync(cookieAna);
        var deCasa = await _fabrica.CrearPartidaAsync(cookieCasa);

        await using var arbitro = await _fabrica.ConectarAsync(cookieAna);
        await arbitro.Conexion.InvokeAsync<JsonElement>("Unirse", deAna, "Staff");
        await arbitro.Conexion.InvokeAsync<JsonElement>("Unirse", deAna, "Tablero");

        foreach (var (cookie, partida, rol) in new[]
        {
            (cookieBeto, deAna, "Staff"), (cookieCasa, deAna, "Staff"), (null, deAna, "Tablero"), (cookieAna, deCasa, "Staff"),
        })
        {
            await using var ajena = await _fabrica.ConectarAsync(cookie);
            var error = await Assert.ThrowsAsync<HubException>(() => ajena.Conexion.InvokeAsync<JsonElement>("Unirse", partida, rol));
            Assert.Contains("NoPermitido", error.Message, StringComparison.Ordinal);
        }

        Assert.Equal(deAna, await ActualAsync(cookieAna));
        Assert.Equal(deCasa, await ActualAsync(cookieCasa));
        Assert.Equal(deCasa, await ActualAsync(null));
        Assert.Null(await ActualAsync(cookieBeto));
    }

    [Fact]
    public async Task R_SAL_07_el_arbitro_de_una_sala_no_toca_las_preguntas_ni_la_musica_de_todos()
    {
        var sala = await Salas.AbrirAsync("ana", "Posada", default);
        var cookie = await EntrarAsync(sala.CodigoArbitro);

        using var preguntas = await PedirAsync(HttpMethod.Get, "/api/preguntas", cookie);
        using var borrar = await PedirAsync(HttpMethod.Delete, "/api/musica/no-importa", cookie);

        Assert.Equal(HttpStatusCode.Forbidden, preguntas.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, borrar.StatusCode);
    }

    [Fact]
    public async Task R_SAL_03_al_generar_otro_codigo_la_sesion_abierta_deja_de_valer()
    {
        var sala = await Salas.AbrirAsync("ana", "Posada", default);
        var cookie = await EntrarAsync(sala.CodigoArbitro);
        await _fabrica.CrearPartidaAsync(cookie);

        await Salas.RotarAsync(sala.Id, Rol.Staff, default);

        using var respuesta = await PedirAsync(HttpMethod.Post, "/api/partidas", cookie, new { });
        Assert.Equal(HttpStatusCode.Unauthorized, respuesta.StatusCode);
    }

    [Fact]
    public async Task R_SAL_08_quien_entra_con_pin_reparte_codigos_que_abren_su_partida()
    {
        var casa = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        var partida = await _fabrica.CrearPartidaAsync(casa);
        var codigos = await InvitarAsync(casa);
        Assert.Equal(codigos, await InvitarAsync(casa));

        var presentador = await EntrarAsync(codigos.Presentador);
        var arbitro = await EntrarAsync(codigos.Arbitro);

        Assert.Equal(partida, await ActualAsync(presentador));
        await using var pantalla = await _fabrica.ConectarAsync(presentador);
        await pantalla.Conexion.InvokeAsync<JsonElement>("Unirse", partida, "Presentador");

        using var sinPermiso = await PedirAsync(HttpMethod.Post, "/api/invitaciones", arbitro, new { });
        using var preguntas = await PedirAsync(HttpMethod.Get, "/api/preguntas", arbitro);
        using var anonimo = await PedirAsync(HttpMethod.Post, "/api/invitaciones", null, new { });
        Assert.Equal(HttpStatusCode.Forbidden, sinPermiso.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, preguntas.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, anonimo.StatusCode);
    }

    private async Task<(string Arbitro, string Presentador)> InvitarAsync(string cookie)
    {
        using var respuesta = await PedirAsync(HttpMethod.Post, "/api/invitaciones", cookie, new { });
        respuesta.EnsureSuccessStatusCode();
        var cuerpo = await respuesta.Content.ReadFromJsonAsync<JsonElement>();
        return (cuerpo.GetProperty("arbitro").GetString()!, cuerpo.GetProperty("presentador").GetString()!);
    }

    private async Task<HttpResponseMessage> CanjearAsync(string codigo)
    {
        using var cliente = _fabrica.ClienteSinCookies();
        return await cliente.PostAsJsonAsync("/api/sesion/codigo", new { codigo });
    }

    private async Task<string> EntrarAsync(string codigo)
    {
        using var respuesta = await CanjearAsync(codigo);
        respuesta.EnsureSuccessStatusCode();
        return respuesta.Headers.GetValues("Set-Cookie").Single(c => c.StartsWith("cc_sesion=", StringComparison.Ordinal)).Split(';')[0];
    }

    private async Task<HttpResponseMessage> PedirAsync(HttpMethod metodo, string ruta, string? cookie, object? cuerpo = null)
    {
        using var cliente = _fabrica.ClienteSinCookies();
        using var solicitud = new HttpRequestMessage(metodo, ruta) { Content = cuerpo is null ? null : JsonContent.Create(cuerpo) };
        if (cookie is not null)
        {
            solicitud.Headers.Add("Cookie", cookie);
        }

        return await cliente.SendAsync(solicitud);
    }

    private async Task<string?> ActualAsync(string? cookie)
    {
        using var respuesta = await PedirAsync(HttpMethod.Get, "/api/partida/actual", cookie);
        return respuesta.StatusCode == HttpStatusCode.NotFound
            ? null
            : (await respuesta.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("partidaId").GetString();
    }
}
