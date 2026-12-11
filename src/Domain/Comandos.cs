namespace CienChamacos.Domain;

/// <summary>
/// Intención de un rol. El motor la acepta (produce eventos) o la rechaza.
/// <para><see cref="CommandId"/> hace idempotente el envío (ADR 0010).
/// <see cref="TurnoId"/> es el turno que veía la pantalla al tocar: si ya cambió, se rechaza como <see cref="CodigoRechazo.TurnoObsoleto"/>.</para>
/// </summary>
public abstract record Comando
{
    public required Guid CommandId { get; init; }
    public required Rol Rol { get; init; }

    /// <summary>Null en comandos que no dependen del turno (pausa, terminar, relojes).</summary>
    public long? TurnoId { get; init; }
}

// ---------- Partida ----------

/// <summary>Reserva las preguntas y abre el primer cara a cara (R-PRE-03, R-PRG-02).</summary>
public sealed record EmpezarPartida : Comando;

/// <summary>Abre la siguiente ronda, ya cerrada y repartida la anterior (R-BAN-02).</summary>
public sealed record SiguienteRonda : Comando;

/// <summary>Termina a la mitad: la partida queda Abandonada (R-FIN-02).</summary>
public sealed record TerminarPartida : Comando;

/// <summary>Modo manual de respaldo: sin relojes automáticos (R-GEN-04).</summary>
public sealed record CambiarModoManual(bool Activo) : Comando;

/// <summary>El ojo de la pregunta: muestra u oculta en el tablero la pregunta del cara a cara o del desempate (D-45).
/// Solo en esas fases; no es una acción deshacible ni cambia el turno.</summary>
public sealed record AlternarPreguntaEnTablero : Comando;

/// <summary>Sonido del tablero, mandado desde el celular del staff (D-41, D-51). <see cref="Volumen"/> es el de los efectos y
/// <see cref="VolumenMusica"/> el de la música (por defecto 100 = la base del tablero), los dos de 0 a 100. No es parte de la partida:
/// no pasa por el motor, no genera eventos ni se guarda en el log; el servidor solo lo recuerda en memoria y lo pone en la vista.</summary>
public sealed record AjustarAudio(int Volumen, bool Silenciado, bool Musica, bool Efectos = true, int VolumenMusica = AudioVista.VolumenMusicaInicial) : Comando;

// ---------- Cara a cara (R-CAC-*) ----------

/// <summary>Responde "sí" al aviso de la muerte súbita: entra una pregunta de reemplazo (R-CAC-15, D-52).</summary>
public sealed record CambiarPreguntaMuerteSubita : Comando;

/// <summary>Responde "seguir con esta" al aviso de la muerte súbita: misma pregunta, se vuelve a preguntar 3 ciclos después (R-CAC-15, D-52).</summary>
public sealed record SeguirMuerteSubita : Comando;

/// <summary>El staff marca qué equipo ganó el botón (R-CAC-01, D19).</summary>
public sealed record MarcarPrimero(Equipo Equipo) : Comando;

/// <summary>"Otra vez": nadie vio quién fue; se repite el duelo con la misma pregunta (R-CAC-02, R-CAC-11).</summary>
public sealed record OtraVez : Comando;

/// <summary>Lo que dijo quien está respondiendo en el cara a cara o en el desempate.
/// <paramref name="Numero"/> = número de la respuesta; null = "No está".</summary>
public sealed record ResponderCara(int? Numero) : Comando;

/// <summary>Dijo una respuesta ya revelada: responde otra vez (R-CAC-07).</summary>
public sealed record RepetidaCara : Comando;

/// <summary>El staff elige quién se queda el control tras el 2.º tope de ciclos (R-CAC-09, D-07) o en modo manual (R-GEN-04).</summary>
public sealed record AsignarControl(Equipo Equipo) : Comando;

/// <summary>Elegir a mano una pregunta libre cuando se agotaron las reservadas (R-PRG-03).</summary>
public sealed record ElegirPregunta(string PreguntaId) : Comando;

/// <summary>Sorteo del desempate; el servidor decide al azar (R-DES-03, D-14).</summary>
public sealed record LanzarMoneda : Comando;

// ---------- Turnos del equipo con el control (R-CTL-*) ----------

/// <summary>El jugador repitió la pregunta: arrancan sus 5 s (R-CTL-03).</summary>
public sealed record YaRepeti : Comando;

/// <summary>Acierto: revela la respuesta y pasa al siguiente jugador.</summary>
public sealed record Revelar(int Numero) : Comando;

/// <summary>Error: una X (R-CTL-07: con 3, robo).</summary>
public sealed record MarcarX : Comando;

/// <summary>Repetida: no hay X y responde otra vez (R-CTL-06).</summary>
public sealed record MarcarRepetida : Comando;

/// <summary>+5 s una vez por turno (R-CTL-05, R-CAC-03).</summary>
public sealed record DarMasTiempo : Comando;

// ---------- Robo (R-ROB-*) ----------

/// <summary>La única respuesta del robo. Null = falló.</summary>
public sealed record ResponderRobo(int? Numero) : Comando;

/// <summary>Repetida en el robo (R-ROB-03).</summary>
public sealed record RepetidaRobo : Comando;

// ---------- Banco y marcador (R-BAN-*) ----------

/// <summary>Corrige el reparto que ya hizo el servidor (R-BAN-02, D-36): el banco pasa al equipo indicado.
/// Solo en el fin de ronda y solo si es distinto del beneficiario actual; sin equipo se rechaza.</summary>
public sealed record ConfirmarReparto(Equipo? Equipo = null) : Comando;

/// <summary>Muestra en el tablero una de las respuestas que faltaron, con 0 puntos, en el fin de ronda (R-BAN-03, D-38).</summary>
public sealed record RevelarRestante(int Numero) : Comando;

/// <summary>Muestra de una vez todas las respuestas que faltaron en el fin de ronda (R-BAN-03, D-38).</summary>
public sealed record RevelarRestantes : Comando;

/// <summary>Ajuste de marcador con motivo, solo en el fin de ronda (R-BAN-04).</summary>
public sealed record AjustarMarcador(Equipo Equipo, int Puntos, string Motivo) : Comando;

// ---------- Pausa y deshacer ----------

public sealed record Pausar : Comando;

public sealed record Reanudar : Comando;

/// <summary>Deshace la última acción del dueño (R-DSH-01 a 04).</summary>
public sealed record Deshacer : Comando;

// ---------- Sistema ----------

/// <summary>Lo encola el servidor cuando vence un reloj. <paramref name="Generacion"/> descarta relojes viejos (ADR 0004).</summary>
public sealed record RelojVencido(string TimerId, int Generacion) : Comando;
