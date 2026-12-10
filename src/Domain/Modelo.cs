namespace CienChamacos.Domain;

/// <summary>Los dos equipos de una partida.</summary>
public enum Equipo
{
    A,
    B,
}

public static class EquipoExtensiones
{
    public static Equipo Rival(this Equipo equipo) => equipo == Equipo.A ? Equipo.B : Equipo.A;
}

/// <summary>Quién manda un comando o recibe una vista.</summary>
public enum Rol
{
    Tablero,
    Staff,
    Presentador,

    /// <summary>El propio servidor (relojes vencidos, recuperación).</summary>
    Sistema,
}

/// <summary>Una respuesta del tablero. <see cref="Numero"/> va de 1 a N, ordenada por puntos (R-PRG-01).</summary>
public sealed record Respuesta(int Numero, string Texto, int Puntos);

public sealed record Pregunta(string Id, string Categoria, string Texto, IReadOnlyList<Respuesta> Respuestas);

/// <param name="Avatar">D-48: id del avatar (ver <see cref="Apariencia.Avatares"/>). <c>null</c> en las partidas guardadas antes: se usa el de por defecto del equipo.</param>
/// <param name="Color">D-48: id del color del cuerpo (ver <see cref="Apariencia.Colores"/>); <c>null</c> = el de por defecto del equipo.</param>
public sealed record EquipoConfig(string Nombre, IReadOnlyList<string> Integrantes, string? Avatar = null, string? Color = null);

/// <summary>Tiempos del juego. Los valores por defecto salen de las reglas y de 01 Fundamentos en Figma.</summary>
public sealed record Tiempos(
    TimeSpan Turno,
    TimeSpan Robo,
    TimeSpan CaraACara,
    TimeSpan MasTiempo,
    TimeSpan MinimoRoboAlReanudar)
{
    /// <summary>Turno 5 s (R-CTL-03), robo 10 s (R-ROB-01), cara a cara 5 s (R-CAC-03), +5 s, mínimo 5 s al reanudar un robo.</summary>
    public static Tiempos PorDefecto { get; } = new(
        TimeSpan.FromSeconds(5),
        TimeSpan.FromSeconds(10),
        TimeSpan.FromSeconds(5),
        TimeSpan.FromSeconds(5),
        TimeSpan.FromSeconds(5));
}

/// <summary>Configuración fija de una partida.</summary>
/// <param name="Multiplicadores">Uno por ronda; por defecto ×1, ×1, ×2, ×3 (R-GEN-01).</param>
/// <param name="ModoManualInicial">Si la partida nace con el modo manual activo, sin relojes (R-GEN-04, D-44). Se guarda en la
/// configuración de la partida, que es parte del log; las partidas guardadas antes no traen el campo y siguen con relojes.</param>
/// <param name="CiclosMuerteSubita">R-CAC-14, D-47: tras cuántos ciclos de muerte súbita sin acierto (un ciclo = una respuesta de cada
/// equipo) se cambia la pregunta por un reemplazo. <c>null</c> (por defecto) = nunca: misma pregunta hasta que alguien acierte.</param>
/// <param name="Musica">D-49: id de la canción del tablero (catálogo de Infrastructure; la API valida que exista y esté descargada).
/// <c>null</c> en las partidas guardadas antes: se usa <see cref="Apariencia.MusicaPorDefecto"/>.</param>
public sealed record ConfigPartida(
    EquipoConfig A,
    EquipoConfig B,
    IReadOnlyList<int> Multiplicadores,
    Tiempos Tiempos,
    bool ModoManualInicial = false,
    int? CiclosMuerteSubita = null,
    string? Musica = null)
{
    public static IReadOnlyList<int> MultiplicadoresPorDefecto { get; } = [1, 1, 2, 3];

    public EquipoConfig De(Equipo equipo) => equipo == Equipo.A ? A : B;

    public string AvatarDe(Equipo equipo) => De(equipo).Avatar ?? Apariencia.AvatarPorDefecto(equipo);

    public string ColorDe(Equipo equipo) => De(equipo).Color ?? Apariencia.ColorPorDefecto(equipo);

    /// <summary>D-49: id de la canción ya resuelto (nunca null).</summary>
    public string MusicaDePartida() => Musica ?? Apariencia.MusicaPorDefecto;
}
