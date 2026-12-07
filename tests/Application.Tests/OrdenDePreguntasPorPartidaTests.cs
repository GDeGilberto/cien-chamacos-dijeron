using CienChamacos.Domain;
using CienChamacos.Pruebas.Falsos;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Time.Testing;

namespace CienChamacos.Application.Tests;

/// <summary>D-43: al crear la partida se baraja la copia de preguntas, fuera del motor; la partida la conserva en el log (D-34).</summary>
public sealed class OrdenDePreguntasPorPartidaTests : IAsyncLifetime
{
    private readonly LogEnMemoria _log = new();
    private readonly FakeTimeProvider _tiempo = new(new DateTimeOffset(2026, 12, 24, 20, 0, 0, TimeSpan.Zero));
    private readonly List<ServicioDePartidas> _servicios = [];

    private static IReadOnlyList<Pregunta> Banco(int cuantas) =>
        [.. Enumerable.Range(1, cuantas).Select(i => new Pregunta($"P{i:D2}", "Posada", $"Pregunta {i}", [new(1, "A", 30), new(2, "B", 20), new(3, "C", 10)]))];

    private ServicioDePartidas Servicio(IReadOnlyList<Pregunta> banco, IAzar? azar = null)
    {
        var servicio = new ServicioDePartidas(
            new MotorFalso(), _log, new RelojesEspia(), new PublicadorEspia(), new FuenteFija(banco), _tiempo, NullLogger<ServicioDePartidas>.Instance, azar);
        _servicios.Add(servicio);
        return servicio;
    }

    private async Task<string[]> IdsGuardadosAsync(string partidaId) =>
        [.. (await _log.LeerAsync(partidaId, default))!.Preguntas.Select(p => p.Id)];

    private static string[] Ids(IReadOnlyList<Pregunta> banco) => [.. banco.Select(p => p.Id)];

    private async Task JugarAsync(string partidaId, params string[] preguntas)
    {
        var ronda = 1;
        foreach (var id in preguntas)
        {
            _log.AgregarPorFuera(partidaId, new RondaAbierta { En = _tiempo.GetUtcNow(), Ronda = ronda++, PreguntaId = id });
        }

        await Task.CompletedTask;
    }

    [Fact]
    public async Task D43_sin_orden_aleatorio_la_copia_queda_en_el_orden_del_csv()
    {
        var banco = Banco(12);
        var id = await Servicio(banco, new AzarConSemilla(1)).CrearAsync(Datos.Config, false, default);

        Assert.Equal(Ids(banco), await IdsGuardadosAsync(id));
    }

    [Fact]
    public async Task D43_con_orden_aleatorio_la_copia_sale_barajada_con_las_mismas_preguntas()
    {
        var banco = Banco(12);
        var id = await Servicio(banco, new AzarConSemilla(1)).CrearAsync(Datos.Config, true, default);

        var guardadas = await IdsGuardadosAsync(id);
        Assert.NotEqual(Ids(banco), guardadas);
        Assert.Equal(Ids(banco), guardadas.Order());
    }

    [Fact]
    public async Task D43_dos_partidas_seguidas_no_repiten_las_que_ya_se_jugaron()
    {
        var banco = Banco(24);
        var servicio = Servicio(banco);
        var primera = await servicio.CrearAsync(Datos.Config, true, default);
        var deLaPrimera = (await IdsGuardadosAsync(primera)).Take(8).ToArray();
        await JugarAsync(primera, deLaPrimera);

        var segunda = await servicio.CrearAsync(Datos.Config, true, default);

        var deLaSegunda = (await IdsGuardadosAsync(segunda)).Take(8).ToArray();
        Assert.Empty(deLaSegunda.Intersect(deLaPrimera));
    }

    [Fact]
    public async Task D43_las_que_nunca_han_salido_van_antes_aunque_el_azar_las_ponga_al_final()
    {
        var banco = Banco(12);
        var servicio = Servicio(banco);
        var anterior = await servicio.CrearAsync(Datos.Config, false, default);
        await JugarAsync(anterior, "P01", "P02", "P03", "P04");

        var id = await servicio.CrearAsync(Datos.Config, true, default);

        var guardadas = await IdsGuardadosAsync(id);
        Assert.Equal(["P01", "P02", "P03", "P04"], guardadas.Skip(8).Order()); // las ya jugadas quedan al final
        Assert.Equal(12, guardadas.Length);
    }

    [Fact]
    public async Task D43_al_agotarse_el_banco_se_vuelve_a_barajar_todo_sin_perder_preguntas()
    {
        var banco = Banco(8);
        var servicio = Servicio(banco);
        var anterior = await servicio.CrearAsync(Datos.Config, false, default);
        await JugarAsync(anterior, [.. Ids(banco)]); // todas ya salieron

        var id = await servicio.CrearAsync(Datos.Config, true, default);

        var guardadas = await IdsGuardadosAsync(id);
        Assert.Equal(Ids(banco), guardadas.Order());
    }

    [Fact]
    public async Task D43_con_la_misma_semilla_sale_el_mismo_orden_y_la_copia_se_recupera_igual_tras_reiniciar()
    {
        var banco = Banco(12);
        var a = await Servicio(banco, new AzarConSemilla(42)).CrearAsync(Datos.Config, true, default);
        var b = await Servicio(banco, new AzarConSemilla(42)).CrearAsync(Datos.Config, true, default);
        Assert.Equal(await IdsGuardadosAsync(a), await IdsGuardadosAsync(b));

        // "Reiniciar": otro servicio reconstruye la partida desde el log y su estado usa la copia guardada, no el CSV.
        var reiniciado = Servicio(Banco(3));
        var estado = await reiniciado.EstadoAsync(a, default);
        Assert.Equal(await IdsGuardadosAsync(a), estado!.Preguntas.Select(p => p.Id));
    }

    [Fact]
    public async Task D43_barajar_no_toca_la_lista_original_del_banco()
    {
        var banco = Banco(12);
        var antes = Ids(banco);
        await Servicio(banco).CrearAsync(Datos.Config, true, default);

        Assert.Equal(antes, Ids(banco));
    }

    [Fact]
    public void D43_barajador_es_fisher_yates_uniforme_y_no_pierde_elementos()
    {
        var veces = new int[5];
        var azar = new AzarConSemilla(3);
        for (var i = 0; i < 5000; i++)
        {
            veces[Barajador.Barajar([0, 1, 2, 3, 4], azar).IndexOf(0)]++;
        }

        Assert.All(veces, v => Assert.InRange(v, 800, 1200)); // cada posición ~1000
    }

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync()
    {
        foreach (var s in _servicios)
        {
            await s.DisposeAsync();
        }
    }
}
