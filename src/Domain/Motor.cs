namespace CienChamacos.Domain;

/// <summary>Hecho que ya ocurrió. Se guarda en el log y reconstruye el estado (ADR 0003).
/// Cada evento concreto lo define el motor; se serializa como JSON con su nombre de tipo.</summary>
public abstract record EventoJuego
{
    /// <summary>Hora del servidor cuando ocurrió.</summary>
    public required DateTimeOffset En { get; init; }

    /// <summary>Comando que lo produjo (null si lo produjo el sistema al recuperar).</summary>
    public Guid? CommandId { get; init; }
}

/// <summary>Orden para el programador de relojes. <see cref="Vence"/> null = cancelar ese reloj.</summary>
public sealed record OrdenReloj(string TimerId, int Generacion, DateTimeOffset? Vence);

public enum CodigoRechazo
{
    /// <summary>Ese rol no puede mandar ese comando.</summary>
    NoPermitido,

    /// <summary>El comando no aplica en la fase actual.</summary>
    EstadoInvalido,

    /// <summary>El turno cambió mientras el usuario tocaba (ADR 0010).</summary>
    TurnoObsoleto,

    /// <summary>Datos fuera de rango (número de respuesta inexistente, motivo vacío…).</summary>
    DatosInvalidos,

    /// <summary>No hay preguntas suficientes (R-PRE-03).</summary>
    PreguntasInsuficientes,
}

public sealed record Rechazo(CodigoRechazo Codigo, string Mensaje);

/// <summary>Resultado de decidir un comando: eventos + relojes, o un rechazo.</summary>
public sealed record Decision(IReadOnlyList<EventoJuego> Eventos, IReadOnlyList<OrdenReloj> Relojes, Rechazo? Rechazo)
{
    public bool Aceptado => Rechazo is null;

    public static Decision Rechazar(CodigoRechazo codigo, string mensaje) => new([], [], new Rechazo(codigo, mensaje));
}

/// <summary>
/// El motor del juego. Puro: sin E/S, sin hora del sistema, sin estado propio.
/// <list type="bullet">
/// <item><see cref="Decidir"/> valida un comando contra el estado y devuelve eventos.</item>
/// <item><see cref="Aplicar"/> pliega un evento sobre el estado (para reconstruir desde el log).</item>
/// </list>
/// Invariante: <c>Decidir(s, c).Eventos.Aggregate(s, Aplicar)</c> es el nuevo estado.
/// </summary>
public interface IMotor
{
    EstadoPartida Crear(string partidaId, ConfigPartida config, IReadOnlyList<Pregunta> preguntas);

    Decision Decidir(EstadoPartida estado, Comando comando, DateTimeOffset ahora);

    EstadoPartida Aplicar(EstadoPartida estado, EventoJuego evento);

    /// <summary>Tras reiniciar el servidor: deja la partida en pausa recuperada, sin relojes (R-PAU-05).</summary>
    Decision Recuperar(EstadoPartida estado, DateTimeOffset ahora);
}
