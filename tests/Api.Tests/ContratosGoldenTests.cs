using System.Text.Json;
using System.Text.Json.Nodes;
using CienChamacos.Domain;
using CienChamacos.Infrastructure;

namespace CienChamacos.Api.Tests;

/// <summary>
/// Golden del contrato (docs/06-contratos.md): las tres vistas con todos sus campos y un sobre de cada comando,
/// serializados con <see cref="JsonJuego.Opciones"/> (las de producción) en <c>web/src/app/core/contratos.golden.json</c>.
/// Si el contrato cambia, la prueba falla. Para aceptar el cambio: <c>ACTUALIZAR_GOLDEN=1 dotnet test</c>,
/// y luego actualiza <c>contratos.ts</c> en el mismo PR.
/// </summary>
public sealed class ContratosGoldenTests
{
    private const string RutaGolden = "web/src/app/core/contratos.golden.json";

    private static readonly JsonSerializerOptions Indentado = new(JsonJuego.Opciones) { WriteIndented = true };

    [Fact]
    public void ADR_0009_el_golden_del_contrato_no_cambia_sin_querer()
    {
        var actual = Serializar(Golden()).ReplaceLineEndings("\n") + "\n";
        var ruta = Path.Combine(RaizDelRepo(), RutaGolden);

        if (Environment.GetEnvironmentVariable("ACTUALIZAR_GOLDEN") == "1")
        {
            File.WriteAllText(ruta, actual);
        }

        Assert.True(File.Exists(ruta), $"Falta {RutaGolden}. Genéralo con ACTUALIZAR_GOLDEN=1 dotnet test.");
        var guardado = File.ReadAllText(ruta).ReplaceLineEndings("\n");
        Assert.True(
            guardado == actual,
            $"El contrato cambió y {RutaGolden} ya no coincide. Si es a propósito, corre ACTUALIZAR_GOLDEN=1 dotnet test y actualiza contratos.ts.");
    }

    [Fact]
    public void El_golden_trae_un_sobre_de_cada_comando()
    {
        var tipos = typeof(Comando).Assembly.GetTypes()
            .Where(t => t is { IsClass: true, IsAbstract: false } && t.IsSubclassOf(typeof(Comando)))
            .Select(t => t.Name)
            .Order(StringComparer.Ordinal);

        Assert.Equal(tipos, Comandos().Select(c => c.GetType().Name).Order(StringComparer.Ordinal));
    }

    [Fact]
    public void El_golden_trae_todos_los_campos_de_las_vistas_poblados()
    {
        var vistas = JsonSerializer.SerializeToNode(Golden(), JsonJuego.Opciones)!["vistas"]!;

        Assert.Empty(Nulos(vistas, "vistas"));
    }

    private static JsonObject Golden() => new()
    {
        ["vistas"] = new JsonObject
        {
            ["tablero"] = JsonSerializer.SerializeToNode(Tablero(), JsonJuego.Opciones),
            ["staff"] = JsonSerializer.SerializeToNode(Staff(), JsonJuego.Opciones),
            ["presentador"] = JsonSerializer.SerializeToNode(Presentador(), JsonJuego.Opciones),
        },
        ["comandos"] = new JsonArray([.. Comandos().Select(Sobre)]),
    };

    private static string Serializar(JsonNode nodo) => nodo.ToJsonString(Indentado);

    /// <summary>Como lo manda la pantalla: <c>{ tipo, commandId, turnoId, payload }</c> (docs/06-contratos.md).</summary>
    private static JsonNode Sobre(Comando comando)
    {
        var payload = JsonSerializer.SerializeToNode(comando, comando.GetType(), JsonJuego.Opciones)!.AsObject();
        foreach (var campo in new[] { "commandId", "turnoId", "rol" })
        {
            payload.Remove(campo);
        }

        return new JsonObject
        {
            ["tipo"] = comando.GetType().Name,
            ["commandId"] = comando.CommandId.ToString(),
            ["turnoId"] = comando.TurnoId,
            ["payload"] = payload,
        };
    }

    private static List<Comando> Comandos()
    {
        var estado = new Motor().Crear("partida-golden", Config(), [Pregunta("P9")]);
        var id = Guid.Parse("11111111-2222-3333-4444-555555555555");
        return
        [
            .. Proyector.Candidatos(estado with { TurnoId = 42 })
                .Select(c => c with { CommandId = id })
                .Select(c => c is ElegirPregunta e ? e with { PreguntaId = "P9" } : c)
                .Select(c => c is ConfirmarReparto r ? r with { Equipo = Equipo.B } : c)
                .Select(c => c is Revelar r ? r with { Numero = 3 } : c)
                .Select(c => c is RevelarRestante r ? r with { Numero = 2 } : c)
                .Select(c => c is ResponderCara r ? r with { Numero = 2 } : c)
                .Select(c => c is AjustarMarcador a ? a with { Motivo = "PONCHE se contó al equipo equivocado", Puntos = 10 } : c)
                .Select(c => c is CambiarModoManual m ? m with { Activo = true } : c),
            new AjustarAudio(40, false, true, false, 60) { CommandId = id, Rol = Rol.Staff, TurnoId = 42 },
            new RelojVencido("R5", 7) { CommandId = id, Rol = Rol.Sistema },
        ];
    }

    // ---------- Vistas de ejemplo con todos los campos poblados ----------

    private static VistaComun Comun() => new(
        "partida-golden",
        Fase.CaraACara,
        new RondaVista(2, 4, 1),
        new EquipoVista("Los Tamaleros", 70, false, "Ana", "estrella", "coral"),
        new EquipoVista("Las Pozoleras", 40, true, "Diana", "arbolito", "menta"),
        16,
        1,
        new RelojVista(TipoReloj.CaraACara, 1_798_142_405_000, 3_000, true),
        TipoPausa.Operativa,
        Equipo.A,
        Equipo.A,
        42,
        2,
        true,
        1,
        1_798_142_402_000,
        [new IntentoVista(Equipo.A, "Ana", false, 3, "BUÑUELOS", 16)],
        new MuerteSubitaVista(Equipo.B, 2, 3),
        "jingle-bells-piano");

    private static PreguntaVista PreguntaVista() => new("Navidad", "Nombra algo que se come en una posada mexicana");

    private static List<CasillaVista> Casillas() =>
    [
        new(1, false, "TAMALES", 0), // restante que el staff mostró en el fin de ronda: vale 0 (R-BAN-03, D-38)
        new(3, true, "BUÑUELOS", 16),
    ];

    private static VistaTablero Tablero() => new(Comun(), PreguntaVista(), Casillas(), "¡Otra vez!", new FalloVista(3, TipoFallo.CaraACara, Equipo.B), new AudioVista(40, false, true, false, 60));

    private static VistaStaff Staff() => new(
        Comun(),
        PreguntaVista(),
        Casillas(),
        [nameof(ResponderCara), nameof(Deshacer)],
        true,
        "Cara a cara: BUÑUELOS",
        "Se acabó el tiempo: ¿No está o Dar más tiempo?",
        [new PreguntaLibreVista("P9", "Navidad", "Nombra algo que se regala en Navidad")],
        Equipo.B,
        [2],
        new AudioVista(40, false, true, false, 60),
        true,
        new TableroVista(true, false));

    private static VistaPresentador Presentador() => new(
        Comun(),
        PreguntaVista(),
        Casillas(),
        "Muy bien, Ana: buñuelos, 16 puntos. Las Pozoleras, ¿podrá Diana superarlo?",
        "Repite la respuesta para que el staff la marque.");

    private static ConfigPartida Config() => new(
        new EquipoConfig("Los Tamaleros", ["Luis", "Ana", "Beto"]),
        new EquipoConfig("Las Pozoleras", ["Carmen", "Diana", "Elena"]),
        ConfigPartida.MultiplicadoresPorDefecto,
        Tiempos.PorDefecto);

    private static Pregunta Pregunta(string id) => new(id, "Navidad", "Nombra algo que se regala en Navidad",
        [new(1, "ROPA", 30), new(2, "JUGUETES", 25), new(3, "DULCES", 10)]);

    private static IEnumerable<string> Nulos(JsonNode? nodo, string ruta) => nodo switch
    {
        null => [ruta],
        JsonObject o => o.SelectMany(p => Nulos(p.Value, $"{ruta}.{p.Key}")),
        JsonArray a when a.Count == 0 => [$"{ruta}[] vacío"],
        JsonArray a => a.SelectMany((x, i) => Nulos(x, $"{ruta}[{i}]")),
        _ => [],
    };

    private static string RaizDelRepo()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "CienChamacos.slnx")))
        {
            dir = dir.Parent;
        }

        return dir?.FullName ?? throw new InvalidOperationException("No se encontró la raíz del repo (CienChamacos.slnx).");
    }
}
