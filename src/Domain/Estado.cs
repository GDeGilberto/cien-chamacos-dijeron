using System.Collections.Immutable;

namespace CienChamacos.Domain;

public enum Fase
{
    /// <summary>Esperando EMPEZAR.</summary>
    Preparando,

    /// <summary>Duelo para ganar el control (R-CAC-*).</summary>
    CaraACara,

    /// <summary>El equipo con el control responde por turnos (R-CTL-*).</summary>
    Control,

    /// <summary>El rival intenta robar con una respuesta (R-ROB-*).</summary>
    Robo,

    /// <summary>Reparto calculado, esperando que el staff confirme (R-BAN-02).</summary>
    FinRonda,

    /// <summary>Cara a cara de desempate (R-DES-*).</summary>
    Desempate,

    /// <summary>No quedan preguntas reservadas; el staff elige una a mano (R-PRG-03).</summary>
    PreguntasAgotadas,

    /// <summary>Hay ganador (R-FIN-01). Terminal.</summary>
    Terminada,

    /// <summary>Se terminó a la mitad (R-FIN-02). Terminal.</summary>
    Abandonada,
}

public enum PasoCara
{
    EsperandoBoton,
    RespondePrimero,
    RespondeRival,

    /// <summary>2.º tope de ciclos en la ronda: el staff asigna el control (R-CAC-09).</summary>
    EligeControl,

    /// <summary>Desempate sin resolver tras 2 preguntas: falta lanzar la moneda (R-DES-03).</summary>
    Sorteo,
}

public enum PasoControl
{
    /// <summary>Esperando "Ya repetí" del jugador en turno.</summary>
    EsperaYaRepeti,

    /// <summary>Corren sus 5 s.</summary>
    Respondiendo,
}

public enum TipoPausa
{
    /// <summary>La puso el staff (R-PAU-01).</summary>
    Operativa,

    /// <summary>Automática: se cayó quien conduce (R-PAU-04).</summary>
    Sistema,

    /// <summary>Tras reiniciar el servidor (R-PAU-05).</summary>
    Recuperada,
}

public enum TipoReloj
{
    CaraACara,
    Turno,
    Robo,
}

public sealed record RelojActivo(string TimerId, int Generacion, TipoReloj Tipo, DateTimeOffset Vence, bool MasTiempoUsado);

/// <summary>Pausa en curso. <see cref="RestanteReloj"/> guarda lo que le quedaba al reloj al pausar.</summary>
public sealed record PausaActiva(TipoPausa Tipo, RelojActivo? RelojCongelado, TimeSpan? RestanteReloj);

/// <summary>Lo que dijo cada equipo en el cara a cara. <see cref="Numero"/> null = "No está".</summary>
public sealed record IntentoCara(Equipo Equipo, string Jugador, int? Numero);

public sealed record CaraACaraEstado(
    PasoCara Paso,
    Equipo? Primero,
    ImmutableList<IntentoCara> Intentos,
    int Ciclo);

public sealed record Marcador(int A, int B)
{
    public static Marcador Cero { get; } = new(0, 0);

    public int De(Equipo equipo) => equipo == Equipo.A ? A : B;

    public Marcador Sumar(Equipo equipo, int puntos) =>
        equipo == Equipo.A ? this with { A = A + puntos } : this with { B = B + puntos };
}

/// <summary>
/// Estado completo de una partida, reconstruible desde el log de eventos.
/// Lo crea y lo cambia solo el motor. El motor puede agregar propiedades internas que necesite.
/// </summary>
public sealed record EstadoPartida
{
    public required string PartidaId { get; init; }
    public required ConfigPartida Config { get; init; }

    /// <summary>Preguntas disponibles al crear la partida.</summary>
    public required ImmutableList<Pregunta> Preguntas { get; init; }

    /// <summary>Reservadas al EMPEZAR: rondas + 2 de reemplazo + 1 de desempate (R-PRG-02).</summary>
    public ImmutableList<Pregunta> Reservadas { get; init; } = [];

    public Fase Fase { get; init; } = Fase.Preparando;

    /// <summary>0 hasta EMPEZAR; luego 1..N.</summary>
    public int Ronda { get; init; }

    public Pregunta? Pregunta { get; init; }

    public ImmutableHashSet<int> Reveladas { get; init; } = [];

    public int Xs { get; init; }

    /// <summary>Puntos revelados en la ronda, ya multiplicados (R-BAN-01).</summary>
    public int Banco { get; init; }

    public Equipo? EnControl { get; init; }

    public Marcador Marcador { get; init; } = Marcador.Cero;

    public CaraACaraEstado? CaraACara { get; init; }

    public PasoControl? PasoControl { get; init; }

    /// <summary>Índice del siguiente jugador de cada equipo; la rotación sigue entre rondas (R-CTL-01).</summary>
    public ImmutableDictionary<Equipo, int> SiguienteJugador { get; init; } =
        ImmutableDictionary<Equipo, int>.Empty.Add(Equipo.A, 0).Add(Equipo.B, 0);

    public RelojActivo? Reloj { get; init; }

    public PausaActiva? Pausa { get; init; }

    public Equipo? Ganador { get; init; }

    /// <summary>Modo manual de respaldo: no se programan relojes (R-GEN-04).</summary>
    public bool ModoManual { get; init; }

    /// <summary>Sube cada vez que cambia el turno o la fase. Las pantallas lo mandan con cada comando (ADR 0010).</summary>
    public long TurnoId { get; init; }

    /// <summary>Cantidad de eventos aplicados.</summary>
    public long Version { get; init; }

    public bool Terminal => Fase is Fase.Terminada or Fase.Abandonada;
}
