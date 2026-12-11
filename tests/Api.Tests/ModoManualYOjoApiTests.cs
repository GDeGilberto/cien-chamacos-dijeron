using System.Net.Http.Json;
using System.Text.Json;
using CienChamacos.Application;
using CienChamacos.Domain;
using CienChamacos.Infrastructure;
using Microsoft.Extensions.DependencyInjection;

namespace CienChamacos.Api.Tests;

/// <summary>D-44 (modo manual por defecto) y D-45 (ojo de la pregunta) de punta a punta con el motor real y SQLite.</summary>
public sealed class ModoManualYOjoApiTests : IDisposable
{
    private FabricaDeJuego _fabrica = new() { UsarMotorReal = true };

    private async Task<string> CrearAsync(string cookie, bool? modoManual)
    {
        using var cliente = _fabrica.ClienteSinCookies();
        var cuerpo = new Dictionary<string, object?>
        {
            ["equipoA"] = new { nombre = "A", integrantes = new[] { "Luis" } },
            ["equipoB"] = new { nombre = "B", integrantes = new[] { "Ana" } },
            ["ordenAleatorio"] = false,
        };
        if (modoManual is not null)
        {
            cuerpo["modoManual"] = modoManual;
        }

        using var solicitud = new HttpRequestMessage(HttpMethod.Post, "/api/partidas") { Content = JsonContent.Create(cuerpo) };
        solicitud.Headers.Add("Cookie", cookie);
        using var respuesta = await cliente.SendAsync(solicitud);
        respuesta.EnsureSuccessStatusCode();
        return (await respuesta.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("partidaId").GetString()!;
    }

    private Task<EstadoPartida?> Estado(string id) =>
        _fabrica.Services.GetRequiredService<IServicioDePartidas>().EstadoAsync(id, default);

    [Fact]
    public async Task D_44_sin_el_campo_la_partida_nace_en_modo_manual_y_no_programa_relojes()
    {
        var cookie = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        var id = await CrearAsync(cookie, null);
        Assert.True((await Estado(id))!.ModoManual);

        await using var staff = await _fabrica.ConectarAsync(cookie);
        await staff.UnirseAsync(id, Rol.Staff);
        await Mandar(staff, id, "EmpezarPartida");
        await Mandar(staff, id, "SiguienteRonda");
        await Mandar(staff, id, "MarcarPrimero", new { equipo = "A" });

        Assert.Null((await Estado(id))!.Reloj);
    }

    [Fact]
    public async Task D_44_modoManual_false_pide_relojes_y_el_interruptor_sigue_funcionando()
    {
        var cookie = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        var id = await CrearAsync(cookie, false);
        Assert.False((await Estado(id))!.ModoManual);

        await using var staff = await _fabrica.ConectarAsync(cookie);
        await staff.UnirseAsync(id, Rol.Staff);
        await Mandar(staff, id, "CambiarModoManual", new { activo = true });
        Assert.True((await Estado(id))!.ModoManual);
    }

    [Fact]
    public async Task D_44_el_modo_manual_inicial_sobrevive_a_un_reinicio_porque_esta_en_el_log()
    {
        var cookie = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        var id = await CrearAsync(cookie, null);
        var carpeta = _fabrica.Carpeta;
        await _fabrica.DisposeAsync();

        _fabrica = new FabricaDeJuego(carpeta) { UsarMotorReal = true };
        Assert.True((await Estado(id))!.ModoManual);
    }

    [Fact]
    public void D_44_una_configuracion_guardada_sin_el_campo_sigue_con_relojes()
    {
        const string vieja = """
            {"a":{"nombre":"A","integrantes":["Luis"]},"b":{"nombre":"B","integrantes":["Ana"]},"multiplicadores":[1,1,2,3],
             "tiempos":{"turno":"00:00:05","robo":"00:00:10","caraACara":"00:00:05","masTiempo":"00:00:05","minimoRoboAlReanudar":"00:00:05"}}
            """;

        var config = JsonSerializer.Deserialize<ConfigPartida>(vieja, JsonJuego.Opciones)!;

        Assert.False(config.ModoManualInicial);
        Assert.False(new Motor().Crear("p", config, []).ModoManual);
    }

    [Fact]
    public async Task D_45_el_ojo_manda_la_pregunta_al_tablero_y_es_idempotente_por_commandId()
    {
        var cookie = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        var id = await CrearAsync(cookie, null);
        await using var staff = await _fabrica.ConectarAsync(cookie);
        await staff.UnirseAsync(id, Rol.Staff);
        await Mandar(staff, id, "EmpezarPartida");
        await Mandar(staff, id, "SiguienteRonda");
        var servicio = _fabrica.Services.GetRequiredService<IServicioDePartidas>();
        var proyector = _fabrica.Services.GetRequiredService<IProyector>();
        Assert.Null(proyector.Tablero((await Estado(id))!, DateTimeOffset.UnixEpoch).Pregunta);

        var comando = new AlternarPreguntaEnTablero { CommandId = Guid.NewGuid(), Rol = Rol.Staff, TurnoId = (await Estado(id))!.TurnoId };
        var primero = await servicio.EnviarAsync(id, comando, default);
        var repetido = await servicio.EnviarAsync(id, comando, default);

        Assert.True(primero.Aceptado);
        Assert.True(repetido.Aceptado);
        Assert.Equal(primero.Version, repetido.Version);
        var estado = (await Estado(id))!;
        Assert.True(estado.PreguntaEnTablero); // el reenvío no lo vuelve a apagar
        Assert.NotNull(proyector.Tablero(estado, DateTimeOffset.UnixEpoch).Pregunta);
    }

    [Fact]
    public async Task D_52_tras_3_ciclos_de_muerte_subita_el_staff_decide_y_el_aviso_sobrevive_al_log()
    {
        var cookie = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        var id = await CrearAsync(cookie, null);
        await using var staff = await _fabrica.ConectarAsync(cookie);
        await staff.UnirseAsync(id, Rol.Staff);
        await Mandar(staff, id, "EmpezarPartida");
        await Mandar(staff, id, "SiguienteRonda");
        await Mandar(staff, id, "MarcarPrimero", new { equipo = "A" });
        for (var i = 0; i < 8; i++)
        {
            await Mandar(staff, id, "ResponderCara", new { numero = (int?)null }); // 2 del duelo + 3 ciclos
        }

        var proyector = _fabrica.Services.GetRequiredService<IProyector>();
        var estado = (await Estado(id))!;
        var vista = proyector.Staff(estado, DateTimeOffset.UnixEpoch);
        Assert.True(vista.CambioPreguntaPendiente);
        Assert.Contains(nameof(CambiarPreguntaMuerteSubita), vista.ComandosPermitidos);
        Assert.Contains(nameof(SeguirMuerteSubita), vista.ComandosPermitidos);

        await Mandar(staff, id, "SeguirMuerteSubita");
        Assert.False(proyector.Staff((await Estado(id))!, DateTimeOffset.UnixEpoch).CambioPreguntaPendiente);

        for (var i = 0; i < 6; i++)
        {
            await Mandar(staff, id, "ResponderCara", new { numero = (int?)null });
        }

        var anterior = (await Estado(id))!.Pregunta!.Id;
        await Mandar(staff, id, "CambiarPreguntaMuerteSubita");
        var despues = (await Estado(id))!;
        Assert.NotEqual(anterior, despues.Pregunta!.Id);
        Assert.Equal(PasoCara.EsperandoBoton, despues.CaraACara!.Paso);
        Assert.False(proyector.Staff(despues, DateTimeOffset.UnixEpoch).CambioPreguntaPendiente);
    }

    private async Task Mandar(Pantalla staff, string id, string tipo, object? payload = null)
    {
        var turno = (await Estado(id))!.TurnoId;
        var resultado = await staff.EnviarAsync(tipo, payload, turnoId: turno);
        Assert.True(resultado.GetProperty("aceptado").GetBoolean(), resultado.GetRawText());
    }

    public void Dispose() => _fabrica.Dispose();
}
