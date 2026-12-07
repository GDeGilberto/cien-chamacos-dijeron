using System.Net.Http.Json;
using System.Text.Json;
using CienChamacos.Application;
using CienChamacos.Domain;
using Microsoft.Extensions.DependencyInjection;

namespace CienChamacos.Api.Tests;

/// <summary>D-43 de punta a punta con el motor real y SQLite: <c>ordenAleatorio</c> en <c>POST /api/partidas</c>, copia barajada en el log.</summary>
public sealed class OrdenDePreguntasApiTests : IDisposable
{
    private readonly FabricaDeJuego _fabrica = new() { UsarMotorReal = true };

    private static string[] OrdenDelCsv()
    {
        var raiz = new DirectoryInfo(AppContext.BaseDirectory);
        while (!File.Exists(Path.Combine(raiz.FullName, "CienChamacos.slnx")))
        {
            raiz = raiz.Parent!;
        }

        return [.. File.ReadAllLines(Path.Combine(raiz.FullName, "deploy", "preguntas-ejemplo.csv")).Skip(1).Where(l => l.Length > 0).Select(l => l.Split(',')[0])];
    }

    private async Task<string> CrearAsync(string cookie, object? ordenAleatorio)
    {
        using var cliente = _fabrica.ClienteSinCookies();
        var cuerpo = new Dictionary<string, object?>
        {
            ["equipoA"] = new { nombre = "A", integrantes = new[] { "Luis" } },
            ["equipoB"] = new { nombre = "B", integrantes = new[] { "Ana" } },
        };
        if (ordenAleatorio is not null)
        {
            cuerpo["ordenAleatorio"] = ordenAleatorio;
        }

        using var solicitud = new HttpRequestMessage(HttpMethod.Post, "/api/partidas") { Content = JsonContent.Create(cuerpo) };
        solicitud.Headers.Add("Cookie", cookie);
        using var respuesta = await cliente.SendAsync(solicitud);
        respuesta.EnsureSuccessStatusCode();
        return (await respuesta.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("partidaId").GetString()!;
    }

    private static async Task<string[]> GuardadasAsync(FabricaDeJuego fabrica, string partidaId) =>
        [.. (await fabrica.Services.GetRequiredService<ILogDeEventos>().LeerAsync(partidaId, default))!.Preguntas.Select(p => p.Id)];

    [Fact]
    public async Task D43_con_ordenAleatorio_false_la_copia_de_la_partida_es_el_orden_del_csv()
    {
        var cookie = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);

        var id = await CrearAsync(cookie, false);

        Assert.Equal(OrdenDelCsv(), await GuardadasAsync(_fabrica, id));
    }

    [Fact]
    public async Task D43_sin_el_campo_ordenAleatorio_el_valor_por_defecto_es_true_y_la_copia_sale_barajada()
    {
        var cookie = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        var csv = OrdenDelCsv();

        // 12 preguntas: la probabilidad de que el azar criptográfico deje el mismo orden es 1/12!, y se reintenta por si acaso.
        var guardadas = await GuardadasAsync(_fabrica, await CrearAsync(cookie, null));
        for (var i = 0; i < 2 && guardadas.SequenceEqual(csv); i++)
        {
            guardadas = await GuardadasAsync(_fabrica, await CrearAsync(cookie, null));
        }

        Assert.NotEqual(csv, guardadas);
        Assert.Equal(csv.Order(), guardadas.Order());
    }

    [Fact]
    public async Task D43_la_copia_barajada_se_recupera_igual_tras_reiniciar_y_el_motor_reserva_desde_su_principio()
    {
        var cookie = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        var id = await CrearAsync(cookie, true);
        var antes = await GuardadasAsync(_fabrica, id);

        await _fabrica.DisposeAsync();
        await using var reiniciada = new FabricaDeJuego(_fabrica.Carpeta) { UsarMotorReal = true };
        Assert.Equal(antes, await GuardadasAsync(reiniciada, id));

        var servicio = reiniciada.Services.GetRequiredService<IServicioDePartidas>();
        var turno = (await servicio.EstadoAsync(id, default))!.TurnoId;
        var empezar = await servicio.EnviarAsync(id, new EmpezarPartida { CommandId = Guid.NewGuid(), Rol = Rol.Staff, TurnoId = turno }, default);
        Assert.True(empezar.Aceptado, empezar.Rechazo?.Mensaje);
        var estado = (await servicio.EstadoAsync(id, default))!;
        Assert.Equal(antes.Take(4), estado.Reservadas.Take(4).Select(p => p.Id)); // las 4 rondas salen del principio de la copia
    }

    public void Dispose() => _fabrica.Dispose();
}
