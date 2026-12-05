using CienChamacos.Domain;

namespace CienChamacos.Pruebas.Falsos;

/// <summary>Datos ficticios para las pruebas.</summary>
public static class Datos
{
    public static ConfigPartida Config { get; } = new(
        new EquipoConfig("Los Tamaleros", ["Luis", "Ana"]),
        new EquipoConfig("Las Pozoleras", ["Carmen", "Diana"]),
        ConfigPartida.MultiplicadoresPorDefecto,
        Tiempos.PorDefecto);

    /// <summary>Respuestas con textos centinela que el tablero nunca debe ver sin revelar.</summary>
    public static IReadOnlyList<Pregunta> Preguntas { get; } =
    [
        new("P1", "Posada", "Nombra algo que se come en una posada", [
            new(1, "CENTINELA_TAMALES", 30),
            new(2, "CENTINELA_BUNUELOS", 16),
            new(3, "CENTINELA_PONCHE", 12),
        ]),
    ];
}
