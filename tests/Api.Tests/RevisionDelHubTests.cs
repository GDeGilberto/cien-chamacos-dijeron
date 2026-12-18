using CienChamacos.Application;
using CienChamacos.Domain;
using CienChamacos.Infrastructure.Persistencia;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace CienChamacos.Api.Tests;

/// <summary>Correcciones de la revisión del backend (I1, I2, M6) vistas desde el hub.</summary>
public sealed class RevisionDelHubTests : IAsyncLifetime, IDisposable
{
    private readonly ServicioEspia _espia = new();
    private readonly FabricaDeJuego _fabrica;
    private string _cookieStaff = "";
    private string _partidaId = "";

    public RevisionDelHubTests()
    {
        _fabrica = new FabricaDeJuego
        {
            ServiciosExtra = s =>
            {
                s.RemoveAll<IServicioDePartidas>();
                s.AddSingleton<IServicioDePartidas>(sp => _espia.Envolver(sp.GetRequiredService<ServicioDePartidas>()));
            },
        };
    }

    public async Task InitializeAsync()
    {
        _cookieStaff = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        _partidaId = await _fabrica.CrearPartidaAsync(_cookieStaff);
    }

    [Theory]
    [InlineData(Rol.Tablero)]
    [InlineData(Rol.Presentador)]
    public async Task I1_tablero_y_presentador_no_llegan_al_actor_ni_dejan_nada_guardado(Rol rol)
    {
        var cookie = rol == Rol.Presentador ? await _fabrica.IniciarSesionAsync(Rol.Presentador, FabricaDeJuego.PinPresentador) : null;
        await using var pantalla = await _fabrica.ConectarAsync(cookie);
        await pantalla.UnirseAsync(_partidaId, rol);

        var resultado = await pantalla.EnviarAsync("EmpezarPartida");

        Assert.Equal("NoPermitido", resultado.GetProperty("rechazo").GetProperty("codigo").GetString());
        Assert.Equal(0, _espia.Envios);
        await using var db = await _fabrica.Services.GetRequiredService<IDbContextFactory<JuegoDbContext>>().CreateDbContextAsync();
        Assert.Equal(0, await db.Eventos.CountAsync());
    }

    [Fact]
    public async Task I2_cada_arranque_del_servidor_tiene_su_propia_epoca()
    {
        Guid epocaAntes;
        await using (var staff = await _fabrica.ConectarAsync(_cookieStaff))
        {
            var inicial = await staff.UnirseAsync(_partidaId, Rol.Staff);
            epocaAntes = inicial.GetProperty("epoca").GetGuid();
            await staff.EnviarAsync("EmpezarPartida");
            var vista = await staff.EsperarVistaAsync(v => v.GetProperty("seq").GetInt64() == 2);
            Assert.Equal(epocaAntes, vista.GetProperty("epoca").GetGuid());
        }

        await _fabrica.DisposeAsync();
        await using var reiniciada = new FabricaDeJuego(_fabrica.Carpeta);
        var cookie = await reiniciada.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        await using var otraVez = await reiniciada.ConectarAsync(cookie);
        var despues = await otraVez.UnirseAsync(_partidaId, Rol.Staff);

        Assert.NotEqual(Guid.Empty, epocaAntes);
        Assert.NotEqual(epocaAntes, despues.GetProperty("epoca").GetGuid());
        Assert.Equal(1, despues.GetProperty("seq").GetInt64());
    }

    [Fact]
    public async Task M6_sin_cookie_solo_se_puede_abrir_la_partida_actual()
    {
        await using (var staff = await _fabrica.ConectarAsync(_cookieStaff))
        {
            await staff.UnirseAsync(_partidaId, Rol.Staff);
            await staff.EnviarAsync("TerminarPartida");
        }

        await _fabrica.CrearPartidaAsync(_cookieStaff); // la vieja ya no es la actual ni está activa
        await using var tablero = await _fabrica.ConectarAsync();
        await Assert.ThrowsAsync<HubException>(() => tablero.UnirseAsync(_partidaId, Rol.Tablero));

        // Con sesión sí se puede: se reconstruye desde el log, con seq 0 porque ya no se guarda en memoria.
        await using var staffOtraVez = await _fabrica.ConectarAsync(_cookieStaff);
        var vista = await staffOtraVez.UnirseAsync(_partidaId, Rol.Staff);
        Assert.Equal("Abandonada", vista.GetProperty("payload").GetProperty("comun").GetProperty("fase").GetString());
        Assert.Equal(0, vista.GetProperty("seq").GetInt64());
    }

    [Fact]
    public async Task M6_el_tablero_sin_cookie_si_ve_la_partida_actual_aunque_haya_terminado()
    {
        await using (var staff = await _fabrica.ConectarAsync(_cookieStaff))
        {
            await staff.UnirseAsync(_partidaId, Rol.Staff);
            await staff.EnviarAsync("TerminarPartida");
        }

        await using var tablero = await _fabrica.ConectarAsync();
        var vista = await tablero.UnirseAsync(_partidaId, Rol.Tablero);

        Assert.Equal("Abandonada", vista.GetProperty("payload").GetProperty("comun").GetProperty("fase").GetString());
    }

    public async Task DisposeAsync()
    {
        await _fabrica.DisposeAsync();
        _fabrica.BorrarCarpeta();
    }

    public void Dispose() => _fabrica.Dispose();

    /// <summary>Cuenta cuántos comandos llegan al servicio de partidas.</summary>
    private sealed class ServicioEspia
    {
        private int _envios;

        public int Envios => _envios;

        public IServicioDePartidas Envolver(IServicioDePartidas real) => new Decorador(real, this);

        private sealed class Decorador(IServicioDePartidas real, ServicioEspia espia) : IServicioDePartidas
        {
            public Task<string> CrearAsync(ConfigPartida config, bool ordenAleatorio, CancellationToken ct, string? salaId = null) => real.CrearAsync(config, ordenAleatorio, ct, salaId);

            public Task<ResultadoComando> EnviarAsync(string partidaId, Comando comando, CancellationToken ct)
            {
                Interlocked.Increment(ref espia._envios);
                return real.EnviarAsync(partidaId, comando, ct);
            }

            public Task<EstadoPartida?> EstadoAsync(string partidaId, CancellationToken ct) => real.EstadoAsync(partidaId, ct);

            public Task RecuperarAsync(CancellationToken ct) => real.RecuperarAsync(ct);
        }
    }
}
