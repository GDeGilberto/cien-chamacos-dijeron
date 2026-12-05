namespace CienChamacos.Domain;

// Vistas por rol (ADR 0009). Son el contrato con las pantallas: docs/06-contratos.md.
// Regla de oro: VistaTablero NUNCA lleva texto ni puntos de una respuesta sin revelar.

/// <summary>Una casilla del tablero. En el tablero, <see cref="Texto"/> y <see cref="Puntos"/> son null si no está revelada.</summary>
public sealed record CasillaVista(int Numero, bool Revelada, string? Texto, int? Puntos);

public sealed record EquipoVista(string Nombre, int Puntos, bool EnControl, string? JugadorEnTurno);

/// <summary>Reloj para animar en el cliente. <see cref="VenceEpochMs"/> es la fecha límite del servidor (ms UTC).
/// En pausa, <see cref="VenceEpochMs"/> es null y <see cref="RestanteMs"/> dice lo que quedaba.</summary>
public sealed record RelojVista(TipoReloj Tipo, long? VenceEpochMs, long? RestanteMs, bool MasTiempoUsado);

public sealed record RondaVista(int Numero, int Total, int Multiplicador);

public sealed record PreguntaVista(string Categoria, string Texto);

/// <summary>Pregunta libre que el staff puede elegir en PreguntasAgotadas (R-PRG-03).</summary>
public sealed record PreguntaLibreVista(string Id, string Categoria, string Texto);

/// <summary>Lo común a las tres pantallas.</summary>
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
    long TurnoId);

/// <summary>Proyector. La pregunta solo aparece cuando ya se leyó (después de MarcarPrimero).</summary>
public sealed record VistaTablero(
    VistaComun Comun,
    PreguntaVista? Pregunta,
    IReadOnlyList<CasillaVista> Casillas,
    string? Aviso);

/// <summary>Celular del staff: ve todo y sabe qué puede tocar.</summary>
public sealed record VistaStaff(
    VistaComun Comun,
    PreguntaVista? Pregunta,
    IReadOnlyList<CasillaVista> Casillas,
    IReadOnlyList<string> ComandosPermitidos,
    bool PuedeDeshacer,
    string? UltimaAccion,
    string? Aviso,
    IReadOnlyList<PreguntaLibreVista> PreguntasLibres);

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
    VistaTablero Tablero(EstadoPartida estado);

    VistaStaff Staff(EstadoPartida estado);

    VistaPresentador Presentador(EstadoPartida estado);
}
