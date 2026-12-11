namespace CienChamacos.Domain;

// Vistas por rol (ADR 0009). Son el contrato con las pantallas: docs/06-contratos.md.
// Regla de oro: VistaTablero NUNCA lleva texto ni puntos de una respuesta sin revelar.

/// <summary>Una casilla del tablero. En el tablero, <see cref="Texto"/> y <see cref="Puntos"/> son null si no está revelada.</summary>
public sealed record CasillaVista(int Numero, bool Revelada, string? Texto, int? Puntos);

/// <param name="Avatar">D-48: id del avatar que eligió el equipo.</param>
/// <param name="Color">D-48: id del color de su avatar.</param>
public sealed record EquipoVista(string Nombre, int Puntos, bool EnControl, string? JugadorEnTurno, string Avatar, string Color);

/// <summary>Reloj para animar en el cliente. <see cref="VenceEpochMs"/> es la fecha límite del servidor (ms UTC).
/// En pausa, <see cref="VenceEpochMs"/> es null y <see cref="RestanteMs"/> dice lo que quedaba.</summary>
public sealed record RelojVista(TipoReloj Tipo, long? VenceEpochMs, long? RestanteMs, bool MasTiempoUsado);

public sealed record RondaVista(int Numero, int Total, int Multiplicador);

public sealed record PreguntaVista(string Categoria, string Texto);

/// <summary>Pregunta libre que el staff puede elegir en PreguntasAgotadas (R-PRG-03).</summary>
public sealed record PreguntaLibreVista(string Id, string Categoria, string Texto);

/// <summary>Lo que dijo un equipo en el cara a cara o el desempate. <see cref="Numero"/>, <see cref="Texto"/> y
/// <see cref="Puntos"/> solo vienen si esa respuesta está revelada (ADR 0009); con <see cref="NoEsta"/> van null.</summary>
public sealed record IntentoVista(Equipo Equipo, string Jugador, bool NoEsta, int? Numero, string? Texto, int? Puntos);

/// <summary>Lo común a las tres pantallas.
/// <para><see cref="Ciclo"/>: ciclo del cara a cara (1..3, solo sube en el desempate; la muerte súbita no entra en esta cuenta y su ciclo va en <see cref="MuerteSubita"/>), null fuera de él. <see cref="PreguntaDesempate"/>: 1 o 2
/// en el desempate, null fuera de él. <see cref="AhoraEpochMs"/>: hora del servidor al proyectar, para corregir el
/// desfase del reloj del cliente. <see cref="Intentos"/>: lo ya dicho en el cara a cara actual.
/// <see cref="MuerteSubita"/>: null salvo durante la muerte súbita de la ronda (R-CAC-13).
/// <see cref="Musica"/>: D-49, id de la canción de la partida, ya resuelto (nunca null).</para></summary>
public sealed record VistaComun(
    string PartidaId,
    Fase Fase,
    RondaVista? Ronda,
    EquipoVista A,
    EquipoVista B,
    int Banco,
    int Xs,
    RelojVista? Reloj,
    TipoPausa? Pausa,
    Equipo? Ganador,
    Equipo? PrimeroEnCara,
    long TurnoId,
    int? Ciclo,
    bool ModoManual,
    int? PreguntaDesempate,
    long AhoraEpochMs,
    IReadOnlyList<IntentoVista> Intentos,
    MuerteSubitaVista? MuerteSubita = null,
    string Musica = Apariencia.MusicaPorDefecto);

/// <summary>Muerte súbita (R-CAC-13, D-46): <see cref="Habla"/> es el equipo al que le toca responder; <see cref="Ciclo"/> cuenta
/// los ciclos de la muerte súbita (una respuesta de cada equipo); <see cref="DeCiclos"/> es el límite configurado antes de
/// cambiar la pregunta (R-CAC-14), null si la partida no cambia nunca de pregunta: entonces no se muestra "de N".</summary>
public sealed record MuerteSubitaVista(Equipo Habla, int Ciclo, int? DeCiclos);

/// <summary>Último fallo para animar la X en el tablero (D-39). <see cref="Id"/> crece con cada fallo: la pantalla
/// anima solo los ids que no había visto, así no se repite al reconectar. <see cref="Equipo"/> es el equipo que falló.</summary>
public sealed record FalloVista(long Id, TipoFallo Tipo, Equipo Equipo);

/// <summary>Sonido del tablero que fijó el staff (D-41, D-51). <see cref="Volumen"/> es el de los efectos y <see cref="VolumenMusica"/>
/// el de la música, ambos de 0 a 100. Va en la vista del tablero y del staff; no es parte de la partida.</summary>
public sealed record AudioVista(int Volumen, bool Silenciado, bool Musica, bool Efectos = true, int VolumenMusica = AudioVista.VolumenMusicaInicial)
{
    public const int VolumenInicial = 70;

    /// <summary>100 = la música suena a su volumen base del tablero (el que tenía antes de que hubiera barra propia).</summary>
    public const int VolumenMusicaInicial = 100;

    /// <summary>Lo que ve el staff mientras no haya tocado nada: la configuración de arranque del tablero.</summary>
    public static AudioVista Inicial { get; } = new(VolumenInicial, false, true, true);
}

/// <summary>Estado del proyector que ve el staff (D-51): si hay un tablero conectado y si ya activó el sonido (el navegador exige un clic).
/// Lo informa el tablero por el hub; no es parte de la partida y no pausa nada.</summary>
public sealed record TableroVista(bool Conectado, bool SonidoActivo);

/// <summary>Proyector. La pregunta solo aparece cuando ya se leyó (después de MarcarPrimero).
/// <see cref="Fallo"/>: el último fallo de la partida, null mientras no haya o al abrir una ronda (D-39).
/// En FinRonda, las casillas que faltaron llegan con texto y 0 puntos solo cuando el staff las mostró (D-38).
/// <see cref="Audio"/>: el sonido que fijó el staff, null si nunca lo tocó (el tablero usa sus preferencias locales; D-41).</summary>
public sealed record VistaTablero(
    VistaComun Comun,
    PreguntaVista? Pregunta,
    IReadOnlyList<CasillaVista> Casillas,
    string? Aviso,
    FalloVista? Fallo,
    AudioVista? Audio = null);

/// <summary>Celular del staff: ve todo y sabe qué puede tocar. <see cref="Beneficiario"/>: a quién repartió el servidor
/// el banco al cerrar la ronda (null fuera de FinRonda), para mostrarlo y ofrecer la corrección (R-BAN-02).
/// <see cref="PreguntaEnTablero"/>: si el tablero muestra ahora la pregunta; en el cara a cara y el desempate lo cambia el ojo (D-45).
/// <see cref="Tablero"/>: si el proyector está conectado y con sonido (D-51); el servidor siempre lo llena.
/// <see cref="RestantesPorMostrar"/>: en FinRonda, números de las respuestas que faltaron y el tablero aún no muestra (D-38); vacío en las demás fases.</summary>
public sealed record VistaStaff(
    VistaComun Comun,
    PreguntaVista? Pregunta,
    IReadOnlyList<CasillaVista> Casillas,
    IReadOnlyList<string> ComandosPermitidos,
    bool PuedeDeshacer,
    string? UltimaAccion,
    string? Aviso,
    IReadOnlyList<PreguntaLibreVista> PreguntasLibres,
    Equipo? Beneficiario,
    IReadOnlyList<int> RestantesPorMostrar,
    AudioVista? Audio = null,
    bool PreguntaEnTablero = false,
    TableroVista? Tablero = null,
    bool CambioPreguntaPendiente = false);

/// <summary>Celular del presentador: solo lectura con guion (en Navidad no manda comandos).</summary>
public sealed record VistaPresentador(
    VistaComun Comun,
    PreguntaVista? Pregunta,
    IReadOnlyList<CasillaVista> Casillas,
    string Guion,
    string? Siguiente);

/// <summary>Convierte el estado en la vista de cada rol. Puro.</summary>
public interface IProyector
{
    /// <param name="ahora">Hora del servidor; solo se usa para <see cref="VistaComun.AhoraEpochMs"/>.</param>
    VistaTablero Tablero(EstadoPartida estado, DateTimeOffset ahora);

    /// <param name="ahora">Hora del servidor; solo se usa para <see cref="VistaComun.AhoraEpochMs"/>.</param>
    VistaStaff Staff(EstadoPartida estado, DateTimeOffset ahora);

    /// <param name="ahora">Hora del servidor; solo se usa para <see cref="VistaComun.AhoraEpochMs"/>.</param>
    VistaPresentador Presentador(EstadoPartida estado, DateTimeOffset ahora);
}
