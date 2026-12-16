using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CienChamacos.Application;
using CienChamacos.Domain;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;

namespace CienChamacos.Api.Tests;

public sealed class VinculosDeProyectorTests : IAsyncLifetime, IDisposable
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
    public async Task R_SAL_10_la_pantalla_vinculada_ve_el_juego_de_quien_la_confirmo_y_el_numero_sirve_una_vez()
    {
        var ana = await Salas.AbrirAsync("ana", "Posada", default);
        var cookieAna = await EntrarAsync(ana.CodigoArbitro);
        var deAna = await _fabrica.CrearPartidaAsync(cookieAna);
        var vinculo = await PedirAsync();

        using var antes = await CanjearAsync(vinculo.Secreto);
        Assert.Equal(HttpStatusCode.Accepted, antes.StatusCode);

        using var confirmado = await PostAsync("/api/vinculos/confirmar", cookieAna, new { numero = vinculo.Numero });
        Assert.Equal(HttpStatusCode.NoContent, confirmado.StatusCode);
        using var repetido = await PostAsync("/api/vinculos/confirmar", cookieAna, new { token = vinculo.Token });
        Assert.Equal(HttpStatusCode.NotFound, repetido.StatusCode);

        using var canje = await CanjearAsync(vinculo.Secreto);
        Assert.Equal(HttpStatusCode.NoContent, canje.StatusCode);
        var cookieTele = canje.Headers.GetValues("Set-Cookie").Single().Split(';')[0];
        using var otraVez = await CanjearAsync(vinculo.Secreto);
        Assert.Equal(HttpStatusCode.Gone, otraVez.StatusCode);

        await using var tele = await _fabrica.ConectarAsync(cookieTele);
        await tele.Conexion.InvokeAsync<JsonElement>("Unirse", deAna, "Tablero");
        await Assert.ThrowsAsync<HubException>(() => tele.Conexion.InvokeAsync<JsonElement>("Unirse", deAna, "Staff"));

        // La sesión de la pantalla no crea partidas ni confirma otras pantallas.
        using var otra = await PostAsync("/api/vinculos/confirmar", cookieTele, new { numero = "0000" });
        Assert.Equal(HttpStatusCode.Forbidden, otra.StatusCode);

        // Al generar otro código de árbitro, la pantalla vinculada con el anterior se cae.
        var sala = await Salas.CanjearAsync(ana.CodigoArbitro, default);
        await Salas.RotarAsync(sala!.SalaId, Rol.Staff, default);
        await using var caida = await _fabrica.ConectarAsync(cookieTele);
        await Assert.ThrowsAsync<HubException>(() => caida.Conexion.InvokeAsync<JsonElement>("Unirse", deAna, "Tablero"));
    }

    [Fact]
    public async Task R_SAL_10_con_el_PIN_la_pantalla_ve_las_partidas_de_casa_por_el_token_del_QR()
    {
        var cookieCasa = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        var deCasa = await _fabrica.CrearPartidaAsync(cookieCasa);
        var vinculo = await PedirAsync();

        using var confirmado = await PostAsync("/api/vinculos/confirmar", cookieCasa, new { token = vinculo.Token });
        using var canje = await CanjearAsync(vinculo.Secreto);
        var cookieTele = canje.Headers.GetValues("Set-Cookie").Single().Split(';')[0];

        await using var tele = await _fabrica.ConectarAsync(cookieTele);
        await tele.Conexion.InvokeAsync<JsonElement>("Unirse", deCasa, "Tablero");
    }

    [Fact]
    public async Task R_SAL_10_sin_sesion_no_se_confirma_y_adivinar_numeros_se_bloquea()
    {
        var vinculo = await PedirAsync();
        using var sinSesion = await PostAsync("/api/vinculos/confirmar", null, new { numero = vinculo.Numero });
        Assert.Equal(HttpStatusCode.Unauthorized, sinSesion.StatusCode);

        var cookie = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        for (var i = 0; i < 10; i++)
        {
            using var malo = await PostAsync("/api/vinculos/confirmar", cookie, new { numero = "no" });
            Assert.Equal(HttpStatusCode.NotFound, malo.StatusCode);
        }

        using var bloqueado = await PostAsync("/api/vinculos/confirmar", cookie, new { numero = vinculo.Numero });
        Assert.Equal(HttpStatusCode.TooManyRequests, bloqueado.StatusCode);
    }

    [Fact]
    public async Task R_SAL_12_la_tele_sabe_si_su_arbitro_sigue_conectado_y_al_salir_este_se_desvincula()
    {
        var cookieCasa = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        var deCasa = await _fabrica.CrearPartidaAsync(cookieCasa);
        var vinculo = await PedirAsync();
        using var confirmado = await PostAsync("/api/vinculos/confirmar", cookieCasa, new { token = vinculo.Token });
        using var canje = await CanjearAsync(vinculo.Secreto);
        var cookieTele = canje.Headers.GetValues("Set-Cookie").Single().Split(';')[0];

        Assert.Equal((true, false), await EstadoDeLaTeleAsync(cookieTele, deCasa));

        await using var arbitro = await _fabrica.ConectarAsync(cookieCasa);
        await arbitro.Conexion.InvokeAsync<JsonElement>("Unirse", deCasa, "Staff");
        Assert.Equal((true, true), await EstadoDeLaTeleAsync(cookieTele, deCasa));
        Assert.Equal((false, true), await EstadoDeLaTeleAsync(null, deCasa));

        using var cliente = _fabrica.CreateDefaultClient();
        using var salir = new HttpRequestMessage(HttpMethod.Delete, "/api/sesion");
        salir.Headers.Add("Cookie", cookieCasa);
        using var salida = await cliente.SendAsync(salir);
        salida.EnsureSuccessStatusCode();

        Assert.Equal((false, true), await EstadoDeLaTeleAsync(cookieTele, deCasa));
    }

    [Fact]
    public async Task R_SAL_03_cambiar_el_codigo_del_presentador_corta_su_conexion_y_el_codigo_viejo_ya_no_entra()
    {
        var cookieCasa = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        using var invitacion = await PostAsync("/api/invitaciones", cookieCasa, new { });
        var viejo = (await invitacion.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("presentador").GetString()!;
        var cookiePresentador = await EntrarAsync(viejo);
        var partida = await _fabrica.CrearPartidaAsync(cookieCasa);

        await using var presentador = await _fabrica.ConectarAsync(cookiePresentador);
        await presentador.Conexion.InvokeAsync<JsonElement>("Unirse", partida, "Presentador");
        var cortada = new TaskCompletionSource();
        presentador.Conexion.Closed += _ =>
        {
            cortada.TrySetResult();
            return Task.CompletedTask;
        };

        using var cambio = await PostAsync("/api/invitaciones/cambiar", cookieCasa, new { rol = "presentador" });
        cambio.EnsureSuccessStatusCode();
        var nuevo = (await cambio.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("presentador").GetString()!;

        await cortada.Task.WaitAsync(TimeSpan.FromSeconds(5));
        Assert.NotEqual(viejo, nuevo);
        using var conViejo = await PostAsync("/api/sesion/codigo", null, new { codigo = viejo });
        Assert.Equal(HttpStatusCode.Unauthorized, conViejo.StatusCode);
        using var conNuevo = await PostAsync("/api/sesion/codigo", null, new { codigo = nuevo });
        conNuevo.EnsureSuccessStatusCode();
    }

    private async Task<(bool Vinculada, bool Arbitro)> EstadoDeLaTeleAsync(string? cookie, string partida)
    {
        using var cliente = _fabrica.CreateDefaultClient();
        using var pedido = new HttpRequestMessage(HttpMethod.Get, $"/api/vinculos/estado?partida={partida}");
        if (cookie is not null)
        {
            pedido.Headers.Add("Cookie", cookie);
        }

        using var r = await cliente.SendAsync(pedido);
        r.EnsureSuccessStatusCode();
        var c = await r.Content.ReadFromJsonAsync<JsonElement>();
        return (c.GetProperty("vinculada").GetBoolean(), c.GetProperty("arbitro").GetBoolean());
    }

    private async Task<(string Numero, string Token, string Secreto)> PedirAsync()
    {
        using var r = await PostAsync("/api/vinculos", null, new { });
        r.EnsureSuccessStatusCode();
        var c = await r.Content.ReadFromJsonAsync<JsonElement>();
        return (c.GetProperty("numero").GetString()!, c.GetProperty("token").GetString()!, c.GetProperty("secreto").GetString()!);
    }

    private Task<HttpResponseMessage> CanjearAsync(string secreto) => PostAsync("/api/vinculos/canjear", null, new { secreto });

    private async Task<string> EntrarAsync(string codigo)
    {
        using var r = await PostAsync("/api/sesion/codigo", null, new { codigo });
        r.EnsureSuccessStatusCode();
        return r.Headers.GetValues("Set-Cookie").Single().Split(';')[0];
    }

    private async Task<HttpResponseMessage> PostAsync(string ruta, string? cookie, object cuerpo)
    {
        using var cliente = _fabrica.CreateDefaultClient();
        using var pedido = new HttpRequestMessage(HttpMethod.Post, ruta) { Content = JsonContent.Create(cuerpo) };
        if (cookie is not null)
        {
            pedido.Headers.Add("Cookie", cookie);
        }

        return await cliente.SendAsync(pedido);
    }
}
