using System.Collections.Immutable;

namespace CienChamacos.Domain;

/// <summary>Plegado de eventos: cada evento cambia el estado sin tomar decisiones (ADR 0003).</summary>
public sealed partial class Motor
{
    public EstadoPartida Aplicar(EstadoPartida estado, EventoJuego evento)
    {
        ArgumentNullException.ThrowIfNull(estado);
        ArgumentNullException.ThrowIfNull(evento);

        var nuevo = AplicarEvento(estado, evento) with
        {
            Version = estado.Version + 1,
            TurnoId = CambiaTurno(evento) ? estado.TurnoId + 1 : estado.TurnoId,
        };
        return EsDeReloj(evento) ? nuevo : nuevo with { Anuncio = AnuncioDe(evento) };
    }

    /// <summary>Inicio del anuncio de Deshacer ("Se deshizo: Reveló PONCHE"); solo staff y presentador ven el detalle.</summary>
    public const string PrefijoDeshacer = "Se deshizo";

    /// <summary>El turnoId sube cuando cambia quién responde o la fase; no con relojes ni ajustes (ADR 0010, D-23).</summary>
    private static bool CambiaTurno(EventoJuego evento) => evento is not (
        AccionRegistrada or RelojIniciado or RelojCancelado or TiempoVencido or MasTiempoDado
        or YaRepetiMarcado or RepetidaAnotada or RestantesReveladas or MarcadorAjustado
        or ModoManualCambiado or MonedaLanzada or ParejaRotada or TopeAlcanzado);

    private static bool EsDeReloj(EventoJuego evento) => evento is RelojIniciado or RelojCancelado;

    private static string? AnuncioDe(EventoJuego evento) => evento switch
    {
        OtraVezPedida => "¡Otra vez!",
        AccionDeshecha d => $"{PrefijoDeshacer}: {d.Descripcion}",
        _ => null,
    };

    private static EstadoPartida AplicarEvento(EstadoPartida e, EventoJuego evento) => evento switch
    {
        PartidaEmpezada x => Empezada(e, x),
        RondaAbierta x => RondaNueva(e, x),
        DesempateAbierto x => DesempateNuevo(e, x),
        PreguntaCambiada x => OtraPregunta(e, x),
        PreguntasSeAgotaron => e with { Fase = Fase.PreguntasAgotadas, AvisoPendiente = false },
        PartidaGanada x => Fin(e, Fase.Terminada) with { Ganador = x.Ganador, FormaDeGanar = x.Forma },
        MonedaLanzada => e,
        PartidaAbandonada => Fin(e, Fase.Abandonada) with { Pausa = null },
        ModoManualCambiado x => e with { ModoManual = x.Activo, AvisoPendiente = false },
        PrimeroMarcado x => Cara(e, c => c with { Paso = PasoCara.RespondePrimero, Primero = x.Equipo }) with
        {
            PreguntaMostrada = true,
        },
        OtraVezPedida => Cara(e, c => c with { Paso = PasoCara.EsperandoBoton, Primero = null, Intentos = [] }),
        RespuestaCara x => RespuestaEnCara(e, x),
        ParejaRotada => e with { SiguienteCara = Avanzar(Avanzar(e.SiguienteCara, Equipo.A), Equipo.B) },
        CicloFallido => Cara(e, c => new CaraACaraEstado(PasoCara.EsperandoBoton, null, [], c.Ciclo + 1)),
        TopeAlcanzado => e with { Topes = e.Topes + 1 },
        EleccionDeControlPedida => Cara(e, c => c with { Paso = PasoCara.EligeControl, Primero = null, Intentos = [] }),
        SorteoPedido => Cara(e, c => c with { Paso = PasoCara.Sorteo, Primero = null, Intentos = [] }),
        ControlGanado x => ControlPara(e, x.Equipo),
        RepetidaAnotada => e, // el aviso lo limpia el RelojIniciado que sigue; en el robo se conserva (R-ROB-03)
        YaRepetiMarcado => e with { PasoControl = PasoControl.Respondiendo },
        RespuestaRevelada x => SiguienteTurno(Revelar(e, x.Numero, x.Puntos)),
        XMarcada => SiguienteTurno(e with { Xs = e.Xs + 1 }),
        RoboIniciado => e with { Fase = Fase.Robo, PasoControl = null, AvisoPendiente = false, MasTiempoUsado = false },
        RoboRespondido x => x.Numero is int n ? Revelar(e, n, x.Puntos) : e,
        RondaCerrada x => e with
        {
            Fase = Fase.FinRonda,
            Propuesta = x.Propuesta,
            PasoControl = null,
            AvisoPendiente = false,
            Repartida = false,
        },
        RepartoConfirmado x => SinDeshacer(e) with
        {
            Marcador = e.Marcador.Sumar(x.Equipo, x.Puntos),
            Banco = 0,
            Repartida = true,
        },
        RestantesReveladas => e with { RestantesReveladas = true },
        MarcadorAjustado x => SinDeshacer(e) with { Marcador = Ajustar(e.Marcador, x.Equipo, x.Puntos) }, // como un reparto (R-DSH-02)
        RelojIniciado x => e with
        {
            Reloj = new RelojActivo(x.TimerId, x.Generacion, x.Tipo, x.Vence, e.MasTiempoUsado),
            GeneracionReloj = x.Generacion,
            AvisoPendiente = false,
        },
        RelojCancelado x => e.Reloj?.Generacion == x.Generacion ? e with { Reloj = null } : e,
        TiempoVencido => SinDeshacer(e) with { Reloj = null, AvisoPendiente = true },
        MasTiempoDado => e with { MasTiempoUsado = true },
        PartidaPausada x => Congelar(e, x),
        PartidaReanudada x => e with
        {
            Pausa = null,
            PasoControl = x.TurnoVuelveAEspera ? PasoControl.EsperaYaRepeti : e.PasoControl,
        },
        AccionRegistrada x => e with { AntesDeUltimaAccion = e with { AntesDeUltimaAccion = null }, UltimaAccion = x.Descripcion },
        AccionDeshecha => Restaurar(e),
        _ => throw new ArgumentException($"Evento desconocido: {evento.GetType().Name}", nameof(evento)),
    };

    private static EstadoPartida Empezada(EstadoPartida e, PartidaEmpezada x)
    {
        var ids = x.Rondas.Concat(x.Reemplazos).Concat(x.Desempates);
        return e with
        {
            Reservadas = [.. ids.Select(id => BuscarPregunta(e, id))],
            PreguntasDeRonda = [.. x.Rondas],
            Reemplazos = [.. x.Reemplazos],
            Desempates = [.. x.Desempates],
        };
    }

    private static EstadoPartida RondaNueva(EstadoPartida e, RondaAbierta x) =>
        LimpiarRonda(ConPregunta(e, x.PreguntaId)) with { Fase = Fase.CaraACara, Ronda = x.Ronda };

    private static EstadoPartida DesempateNuevo(EstadoPartida e, DesempateAbierto x) =>
        LimpiarRonda(ConPregunta(e, x.PreguntaId)) with
        {
            Fase = Fase.Desempate,
            EnDesempate = true,
            Desempates = e.Desempates.Remove(x.PreguntaId),
        };

    private static EstadoPartida OtraPregunta(EstadoPartida e, PreguntaCambiada x) =>
        ConPregunta(e, x.PreguntaId) with
        {
            Fase = e.EnDesempate ? Fase.Desempate : Fase.CaraACara,
            Reemplazos = x.Origen == OrigenPregunta.Reemplazo ? e.Reemplazos.Remove(x.PreguntaId) : e.Reemplazos,
            Desempates = x.Origen == OrigenPregunta.Desempate ? e.Desempates.Remove(x.PreguntaId) : e.Desempates,
        };

    /// <summary>Pone una pregunta en juego en BotonesAbiertos, ciclo 1; queda usada en la partida (R-PRG-02).</summary>
    private static EstadoPartida ConPregunta(EstadoPartida e, string preguntaId) => e with
    {
        Pregunta = BuscarPregunta(e, preguntaId),
        Usadas = e.Usadas.Add(preguntaId),
        Reveladas = [],
        CaraACara = new CaraACaraEstado(PasoCara.EsperandoBoton, null, [], 1),
        PreguntaMostrada = false,
        AvisoPendiente = false,
        MasTiempoUsado = false,
    };

    private static EstadoPartida LimpiarRonda(EstadoPartida e) => SinDeshacer(e) with
    {
        Topes = 0,
        Xs = 0,
        Banco = 0,
        EnControl = null,
        PasoControl = null,
        Propuesta = null,
        Repartida = false,
        RestantesReveladas = false,
    };

    private static EstadoPartida Fin(EstadoPartida e, Fase fase) =>
        SinDeshacer(e) with { Fase = fase, Reloj = null, AvisoPendiente = false, PasoControl = null };

    private static EstadoPartida SinDeshacer(EstadoPartida e) => e with { AntesDeUltimaAccion = null, UltimaAccion = null };

    private static EstadoPartida Cara(EstadoPartida e, Func<CaraACaraEstado, CaraACaraEstado> cambio) =>
        e with
        {
            CaraACara = cambio(e.CaraACara ?? new CaraACaraEstado(PasoCara.EsperandoBoton, null, [], 1)),
            AvisoPendiente = false,
            MasTiempoUsado = false,
        };

    private static EstadoPartida RespuestaEnCara(EstadoPartida e, RespuestaCara x)
    {
        var conRespuesta = x.Numero is int n ? Revelar(e, n, x.Puntos) : e;
        return Cara(conRespuesta, c => c with
        {
            Intentos = c.Intentos.Add(new IntentoCara(x.Equipo, x.Jugador, x.Numero)),
            Paso = PasoCara.RespondeRival,
        });
    }

    private static EstadoPartida ControlPara(EstadoPartida e, Equipo equipo) => e with
    {
        Fase = Fase.Control,
        EnControl = equipo,
        PasoControl = PasoControl.EsperaYaRepeti,
        CaraACara = null,
        Xs = 0,
        PreguntaMostrada = true,
        AvisoPendiente = false,
        MasTiempoUsado = false,
    };

    private static EstadoPartida Revelar(EstadoPartida e, int numero, int puntos) =>
        e with { Reveladas = e.Reveladas.Add(numero), Banco = e.Banco + puntos };

    /// <summary>El puntero del equipo en control avanza solo con Revelar o MarcarX (R-CTL-01).</summary>
    private static EstadoPartida SiguienteTurno(EstadoPartida e) => e with
    {
        SiguienteJugador = e.EnControl is Equipo eq ? Avanzar(e.SiguienteJugador, eq) : e.SiguienteJugador,
        PasoControl = PasoControl.EsperaYaRepeti,
        AvisoPendiente = false,
        MasTiempoUsado = false,
    };

    private static ImmutableDictionary<Equipo, int> Avanzar(ImmutableDictionary<Equipo, int> punteros, Equipo equipo) =>
        punteros.SetItem(equipo, punteros.GetValueOrDefault(equipo) + 1);

    /// <summary>D-15: el marcador no baja de 0.</summary>
    private static Marcador Ajustar(Marcador m, Equipo equipo, int puntos) =>
        m.Sumar(equipo, Math.Max(puntos, -m.De(equipo)));

    private static EstadoPartida Congelar(EstadoPartida e, PartidaPausada x)
    {
        var restante = x.RestanteMs is long ms ? TimeSpan.FromMilliseconds(ms) : (TimeSpan?)null;
        return e with { Pausa = new PausaActiva(x.Tipo, e.Reloj, restante), Reloj = null };
    }

    /// <summary>R-DSH-01, D-10: vuelve al estado anterior; si tenía un reloj corriendo, queda en su aviso, sin reloj.
    /// Se conservan el modo manual y la generación de relojes (D-30).</summary>
    private static EstadoPartida Restaurar(EstadoPartida e)
    {
        var antes = e.AntesDeUltimaAccion
            ?? throw new InvalidOperationException("No hay acción que deshacer.");
        return antes with
        {
            Reloj = null,
            AvisoPendiente = !e.ModoManual && (antes.AvisoPendiente || antes.Reloj is not null), // en modo manual no hay avisos (R-GEN-04)
            GeneracionReloj = e.GeneracionReloj,
            ModoManual = e.ModoManual,
            Pausa = null,
            AntesDeUltimaAccion = null,
            UltimaAccion = null,
        };
    }

    private static Pregunta BuscarPregunta(EstadoPartida e, string id) =>
        e.Preguntas.Find(p => p.Id == id)
        ?? throw new InvalidOperationException($"La pregunta {id} no existe en la partida.");
}
