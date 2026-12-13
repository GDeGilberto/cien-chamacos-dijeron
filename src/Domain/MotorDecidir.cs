namespace CienChamacos.Domain;

/// <summary>
/// Motor de reglas de la versión Navidad (docs/03-reglas-del-juego.md). Puro: el tiempo entra como dato
/// y la moneda sale del <see cref="Comando.CommandId"/> (D-31).
/// </summary>
public sealed partial class Motor : IMotor
{
    /// <summary>Reloj de 5 s: respuesta del cara a cara o turno (R-CAC-03, R-CTL-03).</summary>
    public const string R5 = "R5";

    /// <summary>Reloj de 10 s del robo (R-ROB-01).</summary>
    public const string R10 = "R10";

    /// <summary>Reemplazos que se apartan al EMPEZAR (R-PRE-03).</summary>
    public const int PreguntasDeReemplazo = 2;

    /// <summary>Preguntas de desempate que se apartan al EMPEZAR (D-14).</summary>
    public const int PreguntasDeDesempate = 2;

    /// <summary>Ciclos de muerte súbita sin acierto antes de preguntar al staff si cambia la pregunta (R-CAC-15, D-52).</summary>
    public const int CiclosParaPreguntar = 3;

    /// <summary>Ciclos del cara a cara antes del tope (R-CAC-09).</summary>
    public const int TopeDeCiclos = 3;

    public EstadoPartida Crear(string partidaId, ConfigPartida config, IReadOnlyList<Pregunta> preguntas)
    {
        ArgumentNullException.ThrowIfNull(preguntas);
        return new EstadoPartida { PartidaId = partidaId, Config = config, Preguntas = [.. preguntas], ModoManual = config.ModoManualInicial };
    }

    public Decision Decidir(EstadoPartida estado, Comando comando, DateTimeOffset ahora)
    {
        ArgumentNullException.ThrowIfNull(estado);
        ArgumentNullException.ThrowIfNull(comando);

        if (RevisarRol(comando) is { } sinPermiso)
        {
            return Rechazar(sinPermiso);
        }

        var salida = new Salida(this, estado, comando.CommandId, ahora);
        if (comando is RelojVencido vencido)
        {
            Vencer(salida, vencido);
            return salida.Decision();
        }

        if (estado.Terminal)
        {
            return Decision.Rechazar(CodigoRechazo.EstadoInvalido, "La partida ya terminó.");
        }

        // ADR 0010: los comandos de juego traen el turno que veía la pantalla (D-35).
        if (comando.TurnoId is null && !TurnoOpcional(comando))
        {
            return Decision.Rechazar(CodigoRechazo.DatosInvalidos, "Falta el turnoId.");
        }

        // ADR 0010: un toque de un turno que ya cambió no aplica.
        if (comando.TurnoId is long turno && turno != estado.TurnoId)
        {
            return Decision.Rechazar(CodigoRechazo.TurnoObsoleto, "El turno cambió mientras tocabas.");
        }

        // R-PAU-03: en pausa solo se aceptan Reanudar y TerminarPartida.
        if (estado.Pausa is not null && comando is not (Reanudar or TerminarPartida))
        {
            return Decision.Rechazar(CodigoRechazo.EstadoInvalido, "La partida está en pausa.");
        }

        var rechazo = Despachar(salida, comando);
        return rechazo is null ? salida.Decision() : Rechazar(rechazo);
    }

    public Decision Recuperar(EstadoPartida estado, DateTimeOffset ahora)
    {
        ArgumentNullException.ThrowIfNull(estado);
        var salida = new Salida(this, estado, null, ahora);
        // R-PAU-05: pausa recuperada, sin relojes; lo que queda se calcula al reanudar con la fecha límite.
        // Idempotente: si ya había pausa (de cualquier tipo) se conserva; antes de EMPEZAR no hay nada que pausar.
        if (!estado.Terminal && estado.Pausa is null && estado.Fase != Fase.Preparando)
        {
            salida.Emitir(new PartidaPausada { En = ahora, Tipo = TipoPausa.Recuperada });
        }

        return salida.Decision();
    }

    private static Rechazo? Despachar(Salida s, Comando comando) => comando switch
    {
        EmpezarPartida => Empezar(s),
        SiguienteRonda => AbrirSiguiente(s),
        TerminarPartida => Terminar(s),
        CambiarModoManual c => CambiarModo(s, c.Activo),
        AlternarPreguntaEnTablero => AlternarPregunta(s),
        MarcarPrimero c => MarcarQuienFue(s, c.Equipo),
        OtraVez => PedirOtraVez(s),
        ResponderCara c => ContestarCara(s, c.Numero),
        RepetidaCara => AnotarRepetidaCara(s),
        CambiarPreguntaMuerteSubita => CambiarPorAviso(s),
        SeguirMuerteSubita => SeguirPorAviso(s),
        AsignarControl c => DarControl(s, c.Equipo),
        ElegirPregunta c => ElegirOtra(s, c.PreguntaId),
        LanzarMoneda => Sortear(s, comando.CommandId),
        YaRepeti => EmpezarTurno(s),
        Revelar c => RevelarEnTurno(s, c.Numero),
        MarcarX => PonerX(s),
        MarcarRepetida => AnotarRepetidaTurno(s),
        DarMasTiempo => ExtenderTiempo(s),
        ResponderRobo c => ContestarRobo(s, c.Numero),
        RepetidaRobo => AnotarRepetidaRobo(s),
        ConfirmarReparto c => Repartir(s, c.Equipo),
        RevelarRestante c => MostrarRestante(s, c.Numero),
        RevelarRestantes => MostrarRestantes(s),
        AjustarMarcador c => AjustarPuntos(s, c.Equipo, c.Puntos, c.Motivo),
        Pausar => PonerPausa(s, comando.Rol),
        Reanudar => QuitarPausa(s),
        Deshacer => DeshacerUltima(s),
        _ => Invalido($"Comando desconocido: {comando.GetType().Name}"),
    };

    /// <summary>R-GEN-02, R-GEN-03, ADR 0012: en Navidad solo manda el staff; el sistema solo vence relojes y pausa solo.</summary>
    private static Rechazo? RevisarRol(Comando comando) => comando.Rol switch
    {
        Rol.Staff when comando is not RelojVencido => null,
        Rol.Sistema when comando is RelojVencido or Pausar or TerminarPartida => null,
        _ => new Rechazo(CodigoRechazo.NoPermitido, $"{comando.Rol} no puede mandar {comando.GetType().Name}."),
    };

    /// <summary>Comandos que no dependen del turno: pausa, terminar, modo manual y relojes (D-35).</summary>
    private static bool TurnoOpcional(Comando comando) =>
        comando is Pausar or Reanudar or TerminarPartida or CambiarModoManual or RelojVencido;

    private static Decision Rechazar(Rechazo rechazo) => Decision.Rechazar(rechazo.Codigo, rechazo.Mensaje);

    internal static Rechazo Invalido(string mensaje) => new(CodigoRechazo.EstadoInvalido, mensaje);

    internal static Rechazo DatosMal(string mensaje) => new(CodigoRechazo.DatosInvalidos, mensaje);

    /// <summary>ADR 0004: un reloj de generación vieja, cancelado o congelado se descarta sin eventos (D-22).</summary>
    private static void Vencer(Salida s, RelojVencido vencido)
    {
        var e = s.Estado;
        if (e.Reloj is { } r && r.TimerId == vencido.TimerId && r.Generacion == vencido.Generacion && e.Pausa is null)
        {
            s.Emitir(new TiempoVencido { En = s.Ahora, TimerId = r.TimerId, Generacion = r.Generacion });
        }
    }

    /// <summary>Multiplicador de la ronda abierta (R-GEN-01); en el desempate no hay banco (R-DES-02).</summary>
    internal static int Multiplicador(EstadoPartida e) =>
        e.EnDesempate || e.Ronda < 1 ? 0 : e.Config.Multiplicadores[e.Ronda - 1];

    internal static Respuesta? BuscarRespuesta(EstadoPartida e, int numero) =>
        e.Pregunta?.Respuestas.FirstOrDefault(r => r.Numero == numero);

    /// <summary>Número fuera de la pregunta o ya revelado: <see cref="CodigoRechazo.DatosInvalidos"/>.</summary>
    internal static Rechazo? RevisarNumero(EstadoPartida e, int numero)
    {
        if (BuscarRespuesta(e, numero) is null)
        {
            return DatosMal($"La respuesta {numero} no existe.");
        }

        return e.Reveladas.Contains(numero) ? DatosMal($"La respuesta {numero} ya está revelada: usa Repetida.") : null;
    }

    /// <summary>Jugador en la posición <paramref name="indice"/> de la fila; null si el equipo no tiene integrantes (R-CTL-02).</summary>
    public static string? Jugador(ConfigPartida config, Equipo equipo, int indice)
    {
        ArgumentNullException.ThrowIfNull(config);
        var fila = config.De(equipo).Integrantes;
        return fila.Count == 0 ? null : fila[indice % fila.Count];
    }

    /// <summary>Quién responde por <paramref name="equipo"/> en el cara a cara (R-CAC-08).</summary>
    public static string? JugadorDeCara(EstadoPartida e, Equipo equipo)
    {
        ArgumentNullException.ThrowIfNull(e);
        return Jugador(e.Config, equipo, e.SiguienteCara.GetValueOrDefault(equipo));
    }

    /// <summary>Jugador en turno del equipo en control (R-CTL-01, R-CTL-02).</summary>
    public static string? JugadorEnTurno(EstadoPartida e, Equipo equipo)
    {
        ArgumentNullException.ThrowIfNull(e);
        return Jugador(e.Config, equipo, e.SiguienteJugador.GetValueOrDefault(equipo));
    }
}
