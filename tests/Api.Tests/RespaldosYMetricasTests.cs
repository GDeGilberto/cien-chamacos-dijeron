using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CienChamacos.Api.Operacion;
using CienChamacos.Domain;
using CienChamacos.Infrastructure.Persistencia;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.DependencyInjection;

namespace CienChamacos.Api.Tests;

public sealed class RespaldosYMetricasTests : IAsyncLifetime, IDisposable
{
    private readonly FabricaDeJuego _fabrica = new() { Ajustes = new() { ["Juego:RespaldoCadaHoras"] = "24" } };

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync() => await _fabrica.DisposeAsync();

    public void Dispose()
    {
        _fabrica.Dispose();
        _fabrica.BorrarCarpeta();
    }

    [Fact]
    public async Task El_respaldo_automatico_no_se_repite_antes_de_su_plazo()
    {
        using var cliente = _fabrica.CreateClient();
        var respaldo = _fabrica.Services.GetServices<Microsoft.Extensions.Hosting.IHostedService>().OfType<RespaldoProgramado>().Single();

        await respaldo.RevisarAsync(default);
        await respaldo.RevisarAsync(default);

        Assert.Single(Directory.GetFiles(_fabrica.CarpetaRespaldos, "juego-*.db"));
    }

    [Fact]
    public async Task Un_respaldo_se_puede_restaurar_y_trae_las_partidas()
    {
        var cookie = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        var id = await _fabrica.CrearPartidaAsync(cookie);
        var ruta = await _fabrica.Services.GetRequiredService<ServicioDeRespaldos>().RespaldarAsync(default);

        // Restaurar es poner el archivo como juego.db en una carpeta limpia y arrancar.
        // Como en producción: la app no migra al arrancar (de eso se encarga el servicio "migrate").
        var otra = new FabricaDeJuego { Ajustes = new() { ["Juego:MigrarAlArrancar"] = "false" } };
        try
        {
            File.Copy(ruta, otra.ArchivoDb);
            await using (var conexion = new SqliteConnection($"Data Source={otra.ArchivoDb};Mode=ReadOnly;Pooling=False"))
            {
                await conexion.OpenAsync();
                await using var comando = conexion.CreateCommand();
                comando.CommandText = "PRAGMA integrity_check";
                Assert.Equal("ok", await comando.ExecuteScalarAsync());
            }

            using var cliente = otra.CreateClient();
            var actual = await cliente.GetFromJsonAsync<JsonElement>("/api/partida/actual");
            Assert.Equal(id, actual.GetProperty("partidaId").GetString());
        }
        finally
        {
            await otra.DisposeAsync();
            otra.BorrarCarpeta();
        }
    }

    [Fact]
    public async Task Las_metricas_piden_la_clave_de_operacion()
    {
        using var cliente = _fabrica.ClienteSinCookies();

        using var respuesta = await cliente.GetAsync(new Uri("/ops/metricas", UriKind.Relative));

        Assert.Equal(HttpStatusCode.Unauthorized, respuesta.StatusCode);
    }

    [Fact]
    public async Task Las_metricas_cuentan_partidas_y_conexiones()
    {
        var id = await _fabrica.CrearPartidaAsync(await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff));
        await using var tablero = await _fabrica.ConectarAsync();
        await tablero.UnirseAsync(id, Rol.Tablero);
        using var cliente = _fabrica.ClienteSinCookies();
        cliente.DefaultRequestHeaders.Add("X-Ops-Clave", FabricaDeJuego.ClaveOps);

        var metricas = await cliente.GetFromJsonAsync<JsonElement>("/ops/metricas");

        Assert.Equal(1, metricas.GetProperty("partidasActivas").GetInt32());
        Assert.Equal(1, metricas.GetProperty("conexiones").GetInt32());
        Assert.Equal(0, metricas.GetProperty("llamadasRechazadas").GetInt64());
        Assert.True(metricas.GetProperty("memoriaMb").GetInt64() > 0);
    }
}
