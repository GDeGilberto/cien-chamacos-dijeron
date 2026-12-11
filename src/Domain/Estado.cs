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

    /// <summary>Ronda cerrada: el servidor ya repartió el banco; el staff puede corregir (R-BAN-02).</summary>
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

    /// <summary>Fallaron los dos en la ronda: alternan respuestas y el primero en acertar gana el control (R-CAC-13, D-46).</summary>
    MuerteSubita,

    /// <summary>Desempate sin resolver tras 2 preguntas: falta lanzar la moneda (R-DES-03).</summary>
    Sorteo,
}

public enum PasoControl
{
    /// <summary>Esperando "Ya repetí" del jugador en turno. No existe en modo manual (R-GEN-04).</summary>
    EsperaYaRepeti,

    /// <summary>Corren sus 5 s (o ya vencieron: <see cref="EstadoPartida.AvisoPendiente"/> = AvisoTiempo).</summary>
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
    int Ciclo,
    bool CambioPendiente = false);

/// <summary>Qué tipo de respuesta fallada fue (D-39).</summary>
public enum TipoFallo
{
    /// <summary>"No está" en el cara a cara o en el desempate.</summary>
    CaraACara,

    /// <summary>X del equipo en control.</summary>
    Turno,

    /// <summary>El rival no acertó el robo.</summary>
    Robo,
}

/// <summary><see cref="Id"/> crece con cada fallo y no se repite: la pantalla anima la X solo si es un id que no vio.</summary>
public sealed record FalloReciente(long Id, TipoFallo Tipo, Equipo Equipo);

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

    /// <summary>Reservadas al EMPEZAR: rondas + 2 de reemplazo + 2 de desempate (R-PRG-02, D-14, D-20).</summary>
    public ImmutableList<Pregunta> Reservadas { get; init; } = [];

    /// <summary>Id de la pregunta de cada ronda, en orden.</summary>
    public ImmutableList<string> PreguntasDeRonda { get; init; } = [];

    /// <summary>Reemplazos que quedan sin usar (R-CAC-09).</summary>
    public ImmutableList<string> Reemplazos { get; init; } = [];

    /// <summary>Preguntas de desempate que quedan sin usar (R-DES-01, R-DES-03).</summary>
    public ImmutableList<string> Desempates { get; init; } = [];

    /// <summary>Preguntas ya puestas en juego en esta partida; ninguna se repite (R-PRG-02).</summary>
    public ImmutableList<string> Usadas { get; init; } = [];

    /// <summary>True después de EmpezarPartida (pantalla "Reglas", ronda 0; D-28).</summary>
    public bool Empezada => !Reservadas.IsEmpty;

    /// <summary>Veces que se llegó al tope de 3 ciclos en el desempate (R-DES-03). La ronda ya no cuenta topes: la sustituye la muerte súbita (R-CAC-13).</summary>
    public int Topes { get; init; }

    /// <summary>True mientras se juega el desempate (también si se agotan las preguntas en él).</summary>
    public bool EnDesempate { get; init; }

    /// <summary>Fila del cara a cara de cada equipo; empieza en el capitán (R-CAC-08, D-09).</summary>
    public ImmutableDictionary<Equipo, int> SiguienteCara { get; init; } =
        ImmutableDictionary<Equipo, int>.Empty.Add(Equipo.A, 0).Add(Equipo.B, 0);

    /// <summary>La pregunta ya se leyó: el tablero puede mostrarla (después de MarcarPrimero).</summary>
    public bool PreguntaMostrada { get; init; }

    /// <summary>En el cara a cara y el desempate, el staff decidió mostrar la pregunta en el tablero (D-45). Nace oculta al abrir cada
    /// pregunta; en las demás fases el tablero la muestra según <see cref="PreguntaMostrada"/>.</summary>
    public bool PreguntaEnTablero { get; init; }

    /// <summary>Generación del último reloj programado. Solo crece (ADR 0004).</summary>
    public int GeneracionReloj { get; init; }

    /// <summary>El reloj de la respuesta, turno o robo llegó a cero y el staff debe decidir (R-CAC-03, R-CTL-04, R-ROB-02).</summary>
    public bool AvisoPendiente { get; init; }

    /// <summary>Ya se usó "Dar más tiempo" en esta respuesta o turno (R-CAC-03, R-CTL-05).</summary>
    public bool MasTiempoUsado { get; init; }

    /// <summary>Equipo que recibió el banco al cerrar la ronda; cambia si el staff corrige (R-BAN-02).</summary>
    public Equipo? Beneficiario { get; init; }

    /// <summary>Respuestas que faltaron y el staff ya mostró en el tablero; valen 0 (R-BAN-03, D-38). Solo en FinRonda.</summary>
    public ImmutableHashSet<int> RestantesMostradas { get; init; } = [];

    /// <summary>Cuenta de respuestas falladas de toda la partida; solo crece, también al deshacer (D-39). Da el id de <see cref="UltimoFallo"/>.</summary>
    public long Fallos { get; init; }

    /// <summary>Último fallo (X de turno, "No está" en el cara a cara o robo fallado) para animar la X en el tablero (D-39).</summary>
    public FalloReciente? UltimoFallo { get; init; }

    public FormaDeGanar? FormaDeGanar { get; init; }

    /// <summary>Aviso corto para las pantallas ("¡Otra vez!", "Se deshizo: …"). Dura hasta el siguiente evento.</summary>
    public string? Anuncio { get; init; }

    /// <summary>Descripción de la última acción que se puede deshacer (R-DSH-01).</summary>
    public string? UltimaAccion { get; init; }

    /// <summary>Estado anterior a la última acción deshacible; null si no se puede deshacer (R-DSH-01, R-DSH-02).</summary>
    public EstadoPartida? AntesDeUltimaAccion { get; init; }

    public Fase Fase { get; init; } = Fase.Preparando;

    /// <summary>0 hasta EMPEZAR; luego 1..N.</summary>
    public int Ronda { get; init; }

    public Pregunta? Pregunta { get; init; }

    public ImmutableHashSet<int> Reveladas { get; init; } = [];

    public int Xs { get; init; }

    /// <summary>Puntos revelados en la ronda, ya multiplicados (R-BAN-01). Se conserva tras repartir, para poder corregir.</summary>
    public int Banco { get; init; }

    public Equipo? EnControl { get; init; }

    /// <summary>Respuestas de la pregunta que ni salieron ni se han mostrado todavía: lo que el staff aún debe mostrar en FinRonda (D-38).</summary>
    public int RestantesPorMostrar =>
        Fase == Fase.FinRonda && Pregunta is { } p ? p.Respuestas.Count - Reveladas.Count - RestantesMostradas.Count : 0;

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
