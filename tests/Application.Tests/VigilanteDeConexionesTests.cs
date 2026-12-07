using CienChamacos.Domain;
using CienChamacos.Pruebas.Falsos;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Time.Testing;

namespace CienChamacos.Application.Tests;

public sealed class VigilanteDeConexionesTests : IAsyncLifetime, IDisposable
{
    private readonly FakeTimeProvider _tiempo = new(new DateTimeOffset(2026, 12, 24, 20, 0, 0, TimeSpan.Zero));
    private readonly ServicioDePartidas _servicio;
    private readonly VigilanteDeConexiones _vigilante;
    private string _id = "";

    public VigilanteDeConexionesTests()
    {
        _servicio = new ServicioDePartidas(
            new MotorFalso(),
            new LogEnMemoria(),
            new RelojesEspia(),
            new PublicadorEspia(),
            new FuenteFija(Datos.Preguntas),
            _tiempo,
            NullLogger<ServicioDePartidas>.Instance);
        _vigilante = new VigilanteDeConexiones(_servicio, _tiempo, NullLogger<VigilanteDeConexiones>.Instance);
    }

    public async Task InitializeAsync()
    {
        _id = await _servicio.CrearAsync(Datos.Config, false, default);
        await _servicio.EnviarAsync(_id, new EmpezarPartida { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default);
    }

    [Fact]
    public async Task R_PAU_04_staff_sin_conexion_mas_de_10_s_pausa_automatica()
    {
        _vigilante.StaffConectado(_id, "c1");
        _vigilante.ConexionCerrada("c1");

        _tiempo.Advance(TimeSpan.FromSeconds(9.9));
        await Task.Delay(50);
        Assert.Null((await _servicio.EstadoAsync(_id, default))!.Pausa);

        _tiempo.Advance(TimeSpan.FromSeconds(0.1));
        await ServicioDePartidasTests.Esperar(() => _servicio.EstadoAsync(_id, default).Result!.Pausa is not null);
        Assert.Equal(TipoPausa.Sistema, (await _servicio.EstadoAsync(_id, default))!.Pausa!.Tipo);
    }

    [Fact]
    public async Task R_PAU_04_si_el_staff_vuelve_antes_de_la_gracia_no_hay_pausa()
    {
        _vigilante.StaffConectado(_id, "c1");
        _vigilante.ConexionCerrada("c1");
        _tiempo.Advance(TimeSpan.FromSeconds(5));
        _vigilante.StaffConectado(_id, "c2");

        _tiempo.Advance(TimeSpan.FromSeconds(30));
        await Task.Delay(50);

        Assert.Null((await _servicio.EstadoAsync(_id, default))!.Pausa);
    }

    [Fact]
    public async Task R_PAU_04_con_otro_staff_conectado_no_hay_pausa()
    {
        _vigilante.StaffConectado(_id, "c1");
        _vigilante.StaffConectado(_id, "c2");
        _vigilante.ConexionCerrada("c1");

        _tiempo.Advance(TimeSpan.FromSeconds(30));
        await Task.Delay(50);

        Assert.Null((await _servicio.EstadoAsync(_id, default))!.Pausa);
    }

    public async Task DisposeAsync() => await _servicio.DisposeAsync();

    public void Dispose()
    {
        _vigilante.Dispose();
        _servicio.DisposeAsync().AsTask().GetAwaiter().GetResult();
    }
}
