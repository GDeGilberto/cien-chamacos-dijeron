using CienChamacos.Application;
using CienChamacos.Domain;
using CienChamacos.Infrastructure.Persistencia;
using Microsoft.Extensions.DependencyInjection;

namespace CienChamacos.Api.Tests;

/// <summary>Integración con el motor y el proyector reales del Domain: DI, serialización del log y recuperación.</summary>
public sealed class MotorRealTests : IAsyncLifetime, IDisposable
{
    private readonly FabricaDeJuego _fabrica = new() { UsarMotorReal = true };
    private string _cookieStaff = "";
    private string _partidaId = "";

    public async Task InitializeAsync()
    {
        _cookieStaff = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        _partidaId = await _fabrica.CrearPartidaAsync(_cookieStaff);
    }

    [Fact]
    public void Se_registran_el_motor_y_el_proyector_reales_y_sus_eventos()
    {
        Assert.Equal("CienChamacos.Domain.Motor", _fabrica.Services.GetRequiredService<IMotor>().GetType().FullName);
        Assert.Equal("CienChamacos.Domain.Proyector", _fabrica.Services.GetRequiredService<IProyector>().GetType().FullName);
        var tipos = _fabrica.Services.GetRequiredService<SerializadorDeEventos>().Tipos;
        Assert.Contains("PartidaEmpezada", tipos);
        Assert.Contains("RelojIniciado", tipos);
    }

    [Fact]
    public async Task M10_R_FIN_02_TerminarPartida_funciona_en_Preparando()
    {
        await using var staff = await _fabrica.ConectarAsync(_cookieStaff);
        await staff.UnirseAsync(_partidaId, Rol.Staff);

        var resultado = await staff.EnviarAsync("TerminarPartida");

        Assert.True(resultado.GetProperty("aceptado").GetBoolean(), resultado.GetRawText());
        Assert.Equal(Fase.Abandonada, (await Estado(_fabrica))!.Fase);
    }

    [Fact]
    public async Task R_PAU_05_una_partida_real_con_reloj_corriendo_vuelve_en_pausa_recuperada()
    {
        await using (var staff = await _fabrica.ConectarAsync(_cookieStaff))
        {
            await staff.UnirseAsync(_partidaId, Rol.Staff);
            await Aceptado(staff, "EmpezarPartida");
            await Aceptado(staff, "SiguienteRonda");
            await Aceptado(staff, "MarcarPrimero", new { equipo = "A" });
            Assert.NotNull((await Estado(_fabrica))!.Reloj);
        }

        await _fabrica.DisposeAsync();
        await using var reiniciada = new FabricaDeJuego(_fabrica.Carpeta) { UsarMotorReal = true };
        var cookie = await reiniciada.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        await using var otraVez = await reiniciada.ConectarAsync(cookie);
        var vista = await otraVez.UnirseAsync(_partidaId, Rol.Staff);

        var comun = vista.GetProperty("payload").GetProperty("comun");
        Assert.Equal("CaraACara", comun.GetProperty("fase").GetString());
        Assert.Equal("Recuperada", comun.GetProperty("pausa").GetString());
        var estado = await Estado(reiniciada);
        Assert.Null(estado!.Reloj);
        await Aceptado(otraVez, "Reanudar", factory: reiniciada);
    }

    private async Task<EstadoPartida?> Estado(FabricaDeJuego fabrica) =>
        await fabrica.Services.GetRequiredService<IServicioDePartidas>().EstadoAsync(_partidaId, default);

    private async Task Aceptado(Pantalla staff, string tipo, object? payload = null, FabricaDeJuego? factory = null)
    {
        // Los comandos de juego llevan el turnoId vigente (D-35).
        var turno = (await Estado(factory ?? _fabrica))!.TurnoId;
        var resultado = await staff.EnviarAsync(tipo, payload, turnoId: turno);
        Assert.True(resultado.GetProperty("aceptado").GetBoolean(), $"{tipo}: {resultado.GetRawText()}");
    }

    public async Task DisposeAsync()
    {
        await _fabrica.DisposeAsync();
        _fabrica.BorrarCarpeta();
    }

    public void Dispose() => _fabrica.Dispose();
}
