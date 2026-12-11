namespace CienChamacos.Domain;

// Eventos concretos del motor (ADR 0003). Solo propiedades públicas init con tipos simples,
// enums y listas: se guardan como JSON en el log y reconstruyen el estado con IMotor.Aplicar.

/// <summary>De dónde salió una pregunta nueva a mitad de ronda o desempate.</summary>
public enum OrigenPregunta
{
    /// <summary>Reemplazo guardado al EMPEZAR; solo se usa si la partida configura cambiar la pregunta en la muerte súbita (R-CAC-14).</summary>
    Reemplazo,

    /// <summary>2.ª pregunta de desempate (R-DES-03).</summary>
    Desempate,

    /// <summary>Elegida a mano en PreguntasAgotadas (R-PRG-03).</summary>
    Elegida,
}

/// <summary>Cómo se decidió el ganador.</summary>
public enum FormaDeGanar
{
    /// <summary>Más puntos al final (R-FIN-01).</summary>
    Puntos,

    /// <summary>Ganó el duelo de desempate (R-DES-02).</summary>
    Desempate,

    /// <summary>Sorteo con moneda (R-DES-03).</summary>
    Moneda,
}

// ---------- Partida y rondas ----------

/// <summary>Preguntas apartadas al EMPEZAR (R-PRE-03, R-PRG-02, D-14). Ids en orden de uso.</summary>
public sealed record PartidaEmpezada : EventoJuego
{
    public required IReadOnlyList<string> Rondas { get; init; }
    public required IReadOnlyList<string> Reemplazos { get; init; }
    public required IReadOnlyList<string> Desempates { get; init; }
}

/// <summary>Se abre una ronda con su pregunta, en BotonesAbiertos (R-GEN-01).</summary>
public sealed record RondaAbierta : EventoJuego
{
    public required int Ronda { get; init; }
    public required string PreguntaId { get; init; }
}

/// <summary>Empate al final: cara a cara con la pregunta reservada (R-FIN-01, R-DES-01).</summary>
public sealed record DesempateAbierto : EventoJuego
{
    public required string PreguntaId { get; init; }
}

/// <summary>Entra otra pregunta en el mismo cara a cara, ciclo 1 (R-CAC-09, R-DES-03, R-PRG-03).</summary>
public sealed record PreguntaCambiada : EventoJuego
{
    public required string PreguntaId { get; init; }
    public required OrigenPregunta Origen { get; init; }
}

/// <summary>No quedan preguntas reservadas: pausa y elección manual (R-PRG-03).</summary>
public sealed record PreguntasSeAgotaron : EventoJuego;

/// <summary>Hay ganador: la partida queda Terminada (R-FIN-01, R-DES-02, R-DES-03).</summary>
public sealed record PartidaGanada : EventoJuego
{
    public required Equipo Ganador { get; init; }
    public required FormaDeGanar Forma { get; init; }
}

/// <summary>Resultado del sorteo. <see cref="Semilla"/> es el dato del que salió (D-31).</summary>
public sealed record MonedaLanzada : EventoJuego
{
    public required string Semilla { get; init; }
    public required Equipo Resultado { get; init; }
}

/// <summary>Se terminó a la mitad (R-FIN-02).</summary>
public sealed record PartidaAbandonada : EventoJuego;

/// <summary>Modo manual sin relojes (R-GEN-04).</summary>
public sealed record ModoManualCambiado : EventoJuego
{
    public required bool Activo { get; init; }
}

/// <summary>El staff mostró u ocultó la pregunta en el tablero durante el cara a cara o el desempate (D-45).</summary>
public sealed record PreguntaEnTableroCambiada : EventoJuego
{
    public required bool Visible { get; init; }
}

// ---------- Cara a cara ----------

/// <summary>El staff marcó qué equipo ganó el botón (R-CAC-01).</summary>
public sealed record PrimeroMarcado : EventoJuego
{
    public required Equipo Equipo { get; init; }
}

/// <summary>"Otra vez": se repite el duelo con la misma pareja (R-CAC-02, R-CAC-11).</summary>
public sealed record OtraVezPedida : EventoJuego;

/// <summary>Lo que dijo un equipo en el cara a cara. <see cref="Numero"/> null = "No está".
/// <see cref="Puntos"/> ya multiplicados (0 en el desempate).</summary>
public sealed record RespuestaCara : EventoJuego
{
    public required Equipo Equipo { get; init; }
    public required string Jugador { get; init; }
    public int? Numero { get; init; }
    public required int Puntos { get; init; }
}

/// <summary>Se jugó un ciclo completo: la fila del cara a cara avanza en los dos equipos (D-09, D-27).</summary>
public sealed record ParejaRotada : EventoJuego;

/// <summary>Fallaron los dos en el ciclo 1 o 2: siguiente ciclo con la misma pregunta (R-CAC-08).</summary>
public sealed record CicloFallido : EventoJuego;

/// <summary>Fallaron los dos en el ciclo 3 (R-CAC-09, R-DES-03).</summary>
public sealed record TopeAlcanzado : EventoJuego;

/// <summary>Fallaron los dos en la ronda: muerte súbita, alternan respuestas hasta que alguien acierte (R-CAC-13, D-46).</summary>
public sealed record MuerteSubitaIniciada : EventoJuego;

/// <summary>Pasaron 3 ciclos de muerte súbita sin acierto y quedan reemplazos: el staff decide si cambia la pregunta (R-CAC-15, D-52).</summary>
public sealed record CambioDePreguntaPedido : EventoJuego;

/// <summary>El staff eligió seguir con la misma pregunta; la muerte súbita sigue (R-CAC-15, D-52).</summary>
public sealed record MuerteSubitaContinuada : EventoJuego;

/// <summary>2.º tope en el desempate: falta lanzar la moneda (R-DES-03).</summary>
public sealed record SorteoPedido : EventoJuego;

/// <summary>Un equipo gana el control y empieza a jugar (R-CAC-04/05/06/09/12).</summary>
public sealed record ControlGanado : EventoJuego
{
    public required Equipo Equipo { get; init; }
}

/// <summary>Repetida: en el cara a cara, en un turno o en el robo (R-CAC-07, R-CTL-06, R-ROB-03).</summary>
public sealed record RepetidaAnotada : EventoJuego;

// ---------- Turnos y robo ----------

/// <summary>"Ya repetí": empieza a responder (R-CTL-03).</summary>
public sealed record YaRepetiMarcado : EventoJuego;

/// <summary>Acierto en un turno. <see cref="Puntos"/> ya multiplicados (R-BAN-01).</summary>
public sealed record RespuestaRevelada : EventoJuego
{
    public required int Numero { get; init; }
    public required int Puntos { get; init; }
}

/// <summary>Una X en un turno (R-CTL-07).</summary>
public sealed record XMarcada : EventoJuego;

/// <summary>Tercera X: el rival intenta robar (R-CTL-07).</summary>
public sealed record RoboIniciado : EventoJuego;

/// <summary>La única respuesta del robo. <see cref="Numero"/> null = falló (R-ROB-04, R-ROB-05).</summary>
public sealed record RoboRespondido : EventoJuego
{
    public int? Numero { get; init; }
    public required int Puntos { get; init; }
}

/// <summary>Fin de ronda: el servidor reparte el banco al <see cref="Beneficiario"/> (R-CTL-08, R-ROB-04, R-ROB-05,
/// R-BAN-02). Las respuestas que faltaron las muestra el staff después (<see cref="RestanteRevelada"/>, D-38).
/// <see cref="Puntos"/> = banco repartido.</summary>
public sealed record RondaCerrada : EventoJuego
{
    public required Equipo Beneficiario { get; init; }
    public required int Puntos { get; init; }
}

/// <summary>El staff mostró en el tablero una respuesta que faltó: vale 0 y no toca banco ni marcador (R-BAN-03, D-38).</summary>
public sealed record RestanteRevelada : EventoJuego
{
    public required int Numero { get; init; }
}

// ---------- Banco ----------

/// <summary>El staff corrigió el reparto: el banco pasa de <see cref="De"/> a <see cref="A"/> (R-BAN-02, D-36).</summary>
public sealed record RepartoCorregido : EventoJuego
{
    public required Equipo De { get; init; }
    public required Equipo A { get; init; }
    public required int Puntos { get; init; }
}

/// <summary>Ajuste de marcador con motivo (R-BAN-04, D-15). El marcador no baja de 0.</summary>
public sealed record MarcadorAjustado : EventoJuego
{
    public required Equipo Equipo { get; init; }
    public required int Puntos { get; init; }
    public required string Motivo { get; init; }
}

// ---------- Relojes ----------

/// <summary>Arranca un reloj (R5 o R10) con fecha límite del servidor (ADR 0004).</summary>
public sealed record RelojIniciado : EventoJuego
{
    public required string TimerId { get; init; }
    public required int Generacion { get; init; }
    public required TipoReloj Tipo { get; init; }
    public required DateTimeOffset Vence { get; init; }
}

/// <summary>Se cancela el reloj en curso.</summary>
public sealed record RelojCancelado : EventoJuego
{
    public required string TimerId { get; init; }
    public required int Generacion { get; init; }
}

/// <summary>El reloj vigente llegó a cero: aviso al staff, nada se decide solo (R-CAC-03, R-CTL-04, R-ROB-02).</summary>
public sealed record TiempoVencido : EventoJuego
{
    public required string TimerId { get; init; }
    public required int Generacion { get; init; }
}

/// <summary>"Dar más tiempo", una vez por respuesta o turno (R-CAC-03, R-CTL-05).</summary>
public sealed record MasTiempoDado : EventoJuego;

// ---------- Pausa y deshacer ----------

/// <summary>Pausa (R-PAU-01, 04, 05). <see cref="RestanteMs"/> = lo que le quedaba al reloj; null si no había
/// o si se calcula al reanudar desde la fecha límite (pausa recuperada).</summary>
public sealed record PartidaPausada : EventoJuego
{
    public required TipoPausa Tipo { get; init; }
    public long? RestanteMs { get; init; }
}

/// <summary>Sale de la pausa (R-PAU-02). <see cref="TurnoVuelveAEspera"/>: el turno vuelve a esperar "Ya repetí".</summary>
public sealed record PartidaReanudada : EventoJuego
{
    public required bool TurnoVuelveAEspera { get; init; }
}

/// <summary>Marca el inicio de una acción del dueño que se puede deshacer (R-DSH-01).</summary>
public sealed record AccionRegistrada : EventoJuego
{
    public required string Descripcion { get; init; }
}

/// <summary>Evento compensatorio: vuelve al estado anterior a la última acción (R-DSH-01 a 04).</summary>
public sealed record AccionDeshecha : EventoJuego
{
    public required string Descripcion { get; init; }
}
