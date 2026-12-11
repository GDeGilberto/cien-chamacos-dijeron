namespace CienChamacos.Domain.Tests;

/// <summary>Datos de la partida de ejemplo (docs/03-reglas-del-juego.md, sección 3).</summary>
internal static class Datos
{
    public static readonly DateTimeOffset T0 = new(2026, 12, 24, 20, 0, 0, TimeSpan.Zero);

    public const string Tamaleros = "Los Tamaleros";
    public const string Pozoleras = "Las Pozoleras";

    /// <summary>P1 "Nombra algo que se come en una posada mexicana". Todas las preguntas de prueba usan estas respuestas.</summary>
    public static Pregunta Posada(string id) => new(id, "Navidad", "Nombra algo que se come en una posada mexicana",
    [
        new(1, "TAMALES", 30),
        new(2, "PONCHE", 24),
        new(3, "BUÑUELOS", 16),
        new(4, "POZOLE", 12),
        new(5, "BOLO/AGUINALDO", 10),
        new(6, "ROMERITOS", 8),
    ]);

    /// <summary>Banco P1..Pn, todas revisadas.</summary>
    public static List<Pregunta> Banco(int n = 10) => [.. Enumerable.Range(1, n).Select(i => Posada($"P{i}"))];

    /// <summary>Preguntas con textos centinela únicos para la prueba anti fuga (ADR 0009).</summary>
    public static List<Pregunta> BancoCentinela(int n = 10) =>
    [
        .. Enumerable.Range(1, n).Select(i => new Pregunta(
            $"P{i}",
            "Centinela",
            $"QQQ-PREGUNTA-{i}",
            [.. Posada("x").Respuestas.Select(r => r with { Texto = $"ZZZ-P{i}-R{r.Numero}" })])),
    ];

    public static ConfigPartida Config(
        IReadOnlyList<int>? multiplicadores = null,
        IReadOnlyList<string>? a = null,
        IReadOnlyList<string>? b = null,
        bool modoManualInicial = false) => new(
        new EquipoConfig(Tamaleros, a ?? ["Luis", "Ana", "Beto"]),
        new EquipoConfig(Pozoleras, b ?? ["Carmen", "Diana", "Elena"]),
        multiplicadores ?? ConfigPartida.MultiplicadoresPorDefecto,
        Tiempos.PorDefecto,
        modoManualInicial);
}

/// <summary>Comandos del staff con commandId nuevo (los demás roles, con <c>with { Rol = … }</c>).</summary>
internal static class C
{
    private static int contador;

    public static Guid NuevoId() => new(Interlocked.Increment(ref contador), 0, 0, new byte[8]);

    public static EmpezarPartida Empezar() => new() { CommandId = NuevoId(), Rol = Rol.Staff };
    public static SiguienteRonda Siguiente() => new() { CommandId = NuevoId(), Rol = Rol.Staff };
    public static TerminarPartida Terminar() => new() { CommandId = NuevoId(), Rol = Rol.Staff };
    public static AlternarPreguntaEnTablero Ojo() => new() { CommandId = NuevoId(), Rol = Rol.Staff };
    public static CambiarModoManual Manual(bool activo) => new(activo) { CommandId = NuevoId(), Rol = Rol.Staff };
    public static MarcarPrimero Primero(Equipo e) => new(e) { CommandId = NuevoId(), Rol = Rol.Staff };
    public static OtraVez OtraVez() => new() { CommandId = NuevoId(), Rol = Rol.Staff };
    public static ResponderCara Cara(int? n) => new(n) { CommandId = NuevoId(), Rol = Rol.Staff };
    public static CambiarPreguntaMuerteSubita CambiarPregunta() => new() { CommandId = NuevoId(), Rol = Rol.Staff };
    public static SeguirMuerteSubita Seguir() => new() { CommandId = NuevoId(), Rol = Rol.Staff };
    public static RepetidaCara RepetidaCara() => new() { CommandId = NuevoId(), Rol = Rol.Staff };
    public static AsignarControl Asignar(Equipo e) => new(e) { CommandId = NuevoId(), Rol = Rol.Staff };
    public static ElegirPregunta Elegir(string id) => new(id) { CommandId = NuevoId(), Rol = Rol.Staff };
    public static LanzarMoneda Moneda(Guid? id = null) => new() { CommandId = id ?? NuevoId(), Rol = Rol.Staff };
    public static YaRepeti YaRepeti() => new() { CommandId = NuevoId(), Rol = Rol.Staff };
    public static Revelar Revelar(int n) => new(n) { CommandId = NuevoId(), Rol = Rol.Staff };
    public static MarcarX X() => new() { CommandId = NuevoId(), Rol = Rol.Staff };
    public static MarcarRepetida Repetida() => new() { CommandId = NuevoId(), Rol = Rol.Staff };
    public static DarMasTiempo MasTiempo() => new() { CommandId = NuevoId(), Rol = Rol.Staff };
    public static ResponderRobo Robo(int? n) => new(n) { CommandId = NuevoId(), Rol = Rol.Staff };
    public static RepetidaRobo RepetidaRobo() => new() { CommandId = NuevoId(), Rol = Rol.Staff };
    public static ConfirmarReparto Corregir(Equipo? e = null) => new(e) { CommandId = NuevoId(), Rol = Rol.Staff };
    public static RevelarRestante Restante(int n) => new(n) { CommandId = NuevoId(), Rol = Rol.Staff };
    public static RevelarRestantes Restantes() => new() { CommandId = NuevoId(), Rol = Rol.Staff };
    public static AjustarMarcador Ajustar(Equipo e, int puntos, string motivo) =>
        new(e, puntos, motivo) { CommandId = NuevoId(), Rol = Rol.Staff };
    public static Pausar Pausar() => new() { CommandId = NuevoId(), Rol = Rol.Staff };
    public static Reanudar Reanudar() => new() { CommandId = NuevoId(), Rol = Rol.Staff };
    public static Deshacer Deshacer() => new() { CommandId = NuevoId(), Rol = Rol.Staff };
    public static RelojVencido Vencido(string timerId, int generacion) =>
        new(timerId, generacion) { CommandId = NuevoId(), Rol = Rol.Sistema };
}

/// <summary>
/// Constructor de escenarios Dado/Cuando/Entonces. Guarda el log de eventos aceptados, el tiempo
/// (segundos desde <see cref="Datos.T0"/>, como el FakeTimeProvider de los escenarios) y la última decisión.
/// </summary>
internal sealed class Juego
{
    private Juego(ConfigPartida config, IReadOnlyList<Pregunta> preguntas)
    {
        Inicial = Motor.Crear("partida-1", config, preguntas);
        Estado = Inicial;
    }

    public Motor Motor { get; } = new();

    public Proyector Proyector => new(Motor);

    public EstadoPartida Inicial { get; }

    public EstadoPartida Estado { get; private set; }

    public List<EventoJuego> Log { get; } = [];

    public Decision Ultima { get; private set; } = new([], [], null);

    public double T { get; private set; }

    public DateTimeOffset Ahora => Datos.T0.AddSeconds(T);

    /// <summary>Se llama antes de mandar cada comando (para revisar ComandosPermitidos).</summary>
    public Action<Juego, Comando>? AntesDeMandar { get; set; }

    /// <summary>Se llama después de cada decisión aceptada (para revisar vistas e invariantes).</summary>
    public Action<Juego>? DespuesDeAplicar { get; set; }

    public static Juego Nuevo(ConfigPartida? config = null, IReadOnlyList<Pregunta>? preguntas = null) =>
        new(config ?? Datos.Config(), preguntas ?? Datos.Banco());

    // ---------- Dado ----------

    /// <summary>Ronda 1 (×1) con P1 en BotonesAbiertos, Luis vs Carmen.</summary>
    public static Juego EnRonda1(ConfigPartida? config = null, IReadOnlyList<Pregunta>? preguntas = null) =>
        Nuevo(config, preguntas).Y(C.Empezar()).Siguiente();

    /// <summary>BotonesAbiertos de la ronda indicada; las anteriores las gana A con el atajo y un robo fallado.</summary>
    public static Juego EnRonda(int ronda, ConfigPartida? config = null)
    {
        var j = EnRonda1(config);
        for (var r = 1; r < ronda; r++)
        {
            j.RondaRapida(Equipo.A).Siguiente();
        }

        return j;
    }

    /// <summary>Como el staff: muestra lo que faltó en el fin de ronda (D-38) y abre la siguiente ronda, el desempate o el final.</summary>
    public Juego Siguiente()
    {
        if (Estado.RestantesPorMostrar > 0)
        {
            Y(C.Restantes());
        }

        return Y(C.Siguiente());
    }

    /// <summary>Desde BotonesAbiertos: el equipo gana con TAMALES, 3 X y robo fallado; el servidor reparte solo (R-BAN-02).</summary>
    public Juego RondaRapida(Equipo ganador) =>
        Y(C.Primero(ganador)).Y(C.Cara(1)).Y(C.X()).Y(C.X()).Y(C.X()).Y(C.Robo(null));

    /// <summary>Control de A con TAMALES revelada (banco 30 × mult), turno de Luis.</summary>
    public Juego ControlDeA() => Y(C.Primero(Equipo.A)).Y(C.Cara(1));

    /// <summary>Robo de B con banco 70 (TAMALES, PONCHE, BUÑUELOS) y X 3; R10 desde el tiempo actual.</summary>
    public Juego RoboDeB() => ControlDeA().Y(C.Revelar(2)).Y(C.Revelar(3)).Y(C.X()).Y(C.X()).Y(C.X());

    /// <summary>Fallan los dos en el ciclo actual.</summary>
    public Juego FallanLosDos() => Y(C.Primero(Equipo.A)).Y(C.Cara(null)).Y(C.Cara(null));

    /// <summary>Fallan los dos en la ronda y entra la muerte súbita; sigue A, que ganó el botón (R-CAC-13).</summary>
    public Juego MuerteSubita() => FallanLosDos();

    /// <summary>Fallan <paramref name="ciclos"/> ciclos completos (2 respuestas cada uno) en la muerte súbita; empieza A y sigue A.</summary>
    public Juego CiclosFallidos(int ciclos)
    {
        for (var i = 0; i < ciclos * 2; i++)
        {
            Y(C.Cara(null));
        }

        return this;
    }

    /// <summary>Muerte súbita desde BotonesAbiertos: <paramref name="ganador"/> acierta la #1 y se lleva el control (banco 30 × mult).</summary>
    public Juego ControlPorMuerteSubita(Equipo ganador)
    {
        MuerteSubita();
        if (ganador == Equipo.B)
        {
            Y(C.Cara(null)); // A abre y falla: le toca a B
        }

        return Y(C.Cara(1));
    }

    /// <summary>Fallan los dos en tres ciclos seguidos en el desempate (tope, R-DES-03).</summary>
    public Juego LlegaAlTope() => FallanLosDos().FallanLosDos().FallanLosDos();

    /// <summary>Ronda 4 repartida con marcador 200 – 200 (ajustes con motivo, R-BAN-04).</summary>
    public static Juego EmpateEn200()
    {
        var j = EnRonda(4).RondaRapida(Equipo.A); // A: 30 + 30 + 60 + 90 = 210
        return j.Y(C.Ajustar(Equipo.A, -10, "ajuste de prueba")).Y(C.Ajustar(Equipo.B, 200, "ajuste de prueba"));
    }

    // ---------- Cuando ----------

    public Juego En(double segundos)
    {
        T = segundos;
        return this;
    }

    /// <summary>Manda el comando como la pantalla: con el turnoId de la última vista si no trae uno (ADR 0010).</summary>
    public Decision Manda(Comando comando)
    {
        if (comando.TurnoId is null && comando is not RelojVencido)
        {
            comando = comando with { TurnoId = Estado.TurnoId };
        }

        AntesDeMandar?.Invoke(this, comando);
        var decision = Motor.Decidir(Estado, comando, Ahora);
        Registrar(decision);
        return decision;
    }

    /// <summary>Manda y exige que se acepte.</summary>
    public Juego Y(Comando comando)
    {
        var decision = Manda(comando);
        Assert.True(decision.Aceptado, $"{comando.GetType().Name} rechazado: {decision.Rechazo}");
        return this;
    }

    /// <summary>Vence el reloj vigente en su fecha límite (lo encola el servidor).</summary>
    public Juego Vence()
    {
        var reloj = Estado.Reloj ?? throw new InvalidOperationException("No hay reloj corriendo.");
        T = (reloj.Vence - Datos.T0).TotalSeconds;
        return Y(C.Vencido(reloj.TimerId, reloj.Generacion));
    }

    /// <summary>El servidor se reinicia y reconstruye la partida (R-PAU-05).</summary>
    public Juego Recupera()
    {
        Registrar(Motor.Recuperar(Estado, Ahora));
        return this;
    }

    private void Registrar(Decision decision)
    {
        Ultima = decision;
        if (!decision.Aceptado)
        {
            return;
        }

        foreach (var evento in decision.Eventos)
        {
            Estado = Motor.Aplicar(Estado, evento);
            Log.Add(evento);
        }

        DespuesDeAplicar?.Invoke(this);
    }

    // ---------- Entonces ----------

    public string? JugadorEnTurno => Estado.EnControl is Equipo eq ? Motor.JugadorEnTurno(Estado, eq) : null;

    public VistaTablero Tablero => Proyector.Tablero(Estado, Ahora);

    public VistaStaff Staff => Proyector.Staff(Estado, Ahora);

    public VistaPresentador Presentador => Proyector.Presentador(Estado, Ahora);

    /// <summary>Hora absoluta del segundo <paramref name="segundos"/> de este escenario.</summary>
    public DateTimeOffset EnSegundo(double segundos) => Ahora.AddSeconds(segundos - T);

    public void Rechazado(Comando comando, CodigoRechazo codigo)
    {
        var antes = Estado;
        var decision = Manda(comando);
        Assert.False(decision.Aceptado, $"{comando.GetType().Name} debía rechazarse con {codigo}");
        Assert.Equal(codigo, decision.Rechazo!.Codigo);
        Assert.Empty(decision.Eventos);
        Assert.Empty(decision.Relojes);
        Assert.Same(antes, Estado);
    }
}
