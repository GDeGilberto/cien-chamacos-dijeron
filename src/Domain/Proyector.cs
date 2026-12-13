namespace CienChamacos.Domain;

/// <summary>
/// Vistas por rol (ADR 0009). Regla de oro: <see cref="VistaTablero"/> nunca trae texto ni puntos de una
/// casilla sin revelar; las que faltaron llegan con texto y 0 puntos solo cuando el staff las muestra en el fin de ronda (R-BAN-03, D-38).
/// </summary>
public sealed class Proyector(IMotor motor) : IProyector
{
    public Proyector()
        : this(new Motor())
    {
    }

    public VistaTablero Tablero(EstadoPartida estado, DateTimeOffset ahora)
    {
        ArgumentNullException.ThrowIfNull(estado);
        var pregunta = PreguntaEnTablero(estado) ? PreguntaDe(estado) : null;
        return new VistaTablero(
            Comun(estado, ahora),
            pregunta,
            CasillasTablero(estado),
            AvisoTablero(estado),
            estado.UltimoFallo is { } f ? new FalloVista(f.Id, f.Tipo, f.Equipo) : null);
    }

    public VistaStaff Staff(EstadoPartida estado, DateTimeOffset ahora)
    {
        ArgumentNullException.ThrowIfNull(estado);
        var permitidos = ComandosPermitidos(estado);
        var libres = estado.Fase == Fase.PreguntasAgotadas
            ? Motor.PreguntasLibres(estado).Select(p => new PreguntaLibreVista(p.Id, p.Categoria, p.Texto)).ToList()
            : [];
        return new VistaStaff(
            Comun(estado, ahora),
            PreguntaDe(estado),
            CasillasCompletas(estado),
            permitidos,
            permitidos.Contains(nameof(Deshacer)),
            estado.UltimaAccion,
            AvisoStaff(estado, libres.Count),
            libres,
            estado.Fase == Fase.FinRonda ? estado.Beneficiario : null,
            Motor.Pendientes(estado),
            PreguntaEnTablero: PreguntaEnTablero(estado),
            CambioPreguntaPendiente: estado.CaraACara is { Paso: PasoCara.MuerteSubita, CambioPendiente: true });
    }

    public VistaPresentador Presentador(EstadoPartida estado, DateTimeOffset ahora)
    {
        ArgumentNullException.ThrowIfNull(estado);
        return new VistaPresentador(
            Comun(estado, ahora),
            PreguntaDe(estado),
            CasillasCompletas(estado),
            Guion.Para(estado),
            estado.Anuncio ?? Guion.Siguiente(estado));
    }

    /// <summary>Nombres de los comandos que el motor aceptaría ahora del staff. Se calcula probando
    /// <see cref="IMotor.Decidir"/> con cada candidato, así no puede contradecirlo.</summary>
    public IReadOnlyList<string> ComandosPermitidos(EstadoPartida estado)
    {
        ArgumentNullException.ThrowIfNull(estado);
        return Candidatos(estado)
            .Where(c => motor.Decidir(estado, c, DateTimeOffset.UnixEpoch).Aceptado)
            .Select(c => c.GetType().Name)
            .Distinct()
            .ToList();
    }

    /// <summary>Un ejemplo válido de cada comando del staff (con datos que serían aceptados si la fase lo permite).</summary>
    public static IEnumerable<Comando> Candidatos(EstadoPartida estado)
    {
        ArgumentNullException.ThrowIfNull(estado);
        var id = Guid.Empty;
        var turno = estado.TurnoId;
        var oculta = estado.Pregunta?.Respuestas.FirstOrDefault(r => !estado.Reveladas.Contains(r.Numero))?.Numero ?? 1;
        var libre = Motor.PreguntasLibres(estado) is [var primera, ..] ? primera.Id : string.Empty;
        return
        [
            new EmpezarPartida { CommandId = id, Rol = Rol.Staff, TurnoId = turno },
            new SiguienteRonda { CommandId = id, Rol = Rol.Staff, TurnoId = turno },
            new MarcarPrimero(Equipo.A) { CommandId = id, Rol = Rol.Staff, TurnoId = turno },
            new OtraVez { CommandId = id, Rol = Rol.Staff, TurnoId = turno },
            new ResponderCara(null) { CommandId = id, Rol = Rol.Staff, TurnoId = turno },
            new RepetidaCara { CommandId = id, Rol = Rol.Staff, TurnoId = turno },
            new CambiarPreguntaMuerteSubita { CommandId = id, Rol = Rol.Staff, TurnoId = turno },
            new SeguirMuerteSubita { CommandId = id, Rol = Rol.Staff, TurnoId = turno },
            new AsignarControl(Equipo.A) { CommandId = id, Rol = Rol.Staff, TurnoId = turno },
            new ElegirPregunta(libre) { CommandId = id, Rol = Rol.Staff, TurnoId = turno },
            new LanzarMoneda { CommandId = id, Rol = Rol.Staff, TurnoId = turno },
            new YaRepeti { CommandId = id, Rol = Rol.Staff, TurnoId = turno },
            new Revelar(oculta) { CommandId = id, Rol = Rol.Staff, TurnoId = turno },
            new MarcarX { CommandId = id, Rol = Rol.Staff, TurnoId = turno },
            new MarcarRepetida { CommandId = id, Rol = Rol.Staff, TurnoId = turno },
            new DarMasTiempo { CommandId = id, Rol = Rol.Staff, TurnoId = turno },
            new ResponderRobo(null) { CommandId = id, Rol = Rol.Staff, TurnoId = turno },
            new RepetidaRobo { CommandId = id, Rol = Rol.Staff, TurnoId = turno },
            new ConfirmarReparto(estado.Beneficiario?.Rival() ?? Equipo.A) { CommandId = id, Rol = Rol.Staff, TurnoId = turno },
            new RevelarRestante(Motor.Pendientes(estado) is [var pendiente, ..] ? pendiente : 1) { CommandId = id, Rol = Rol.Staff, TurnoId = turno },
            new RevelarRestantes { CommandId = id, Rol = Rol.Staff, TurnoId = turno },
            new AjustarMarcador(Equipo.A, 1, "ajuste") { CommandId = id, Rol = Rol.Staff, TurnoId = turno },
            new Pausar { CommandId = id, Rol = Rol.Staff, TurnoId = turno },
            new Reanudar { CommandId = id, Rol = Rol.Staff, TurnoId = turno },
            new Deshacer { CommandId = id, Rol = Rol.Staff, TurnoId = turno },
            new CambiarModoManual(!estado.ModoManual) { CommandId = id, Rol = Rol.Staff, TurnoId = turno },
            new AlternarPreguntaEnTablero { CommandId = id, Rol = Rol.Staff, TurnoId = turno },
            new TerminarPartida { CommandId = id, Rol = Rol.Staff, TurnoId = turno },
        ];
    }

    private static VistaComun Comun(EstadoPartida e, DateTimeOffset ahora) => new(
        e.PartidaId,
        e.Fase,
        e.Empezada ? new RondaVista(e.Ronda, e.Config.Multiplicadores.Count, Motor.Multiplicador(e)) : null,
        EquipoDe(e, Equipo.A),
        EquipoDe(e, Equipo.B),
        e.Banco,
        e.Xs,
        RelojDe(e),
        e.Pausa?.Tipo,
        e.Ganador,
        e.CaraACara?.Primero,
        e.TurnoId,
        e.CaraACara?.Ciclo,
        e.ModoManual,
        e.EnDesempate ? Math.Min(e.Topes + 1, Motor.PreguntasDeDesempate) : null,
        ahora.ToUnixTimeMilliseconds(),
        IntentosDe(e),
        MuerteSubitaDe(e),
        e.Config.MusicaDePartida());

    private static MuerteSubitaVista? MuerteSubitaDe(EstadoPartida e) =>
        e.Fase == Fase.CaraACara && e.CaraACara is { Paso: PasoCara.MuerteSubita } c
            ? new MuerteSubitaVista(Motor.EquipoQueHabla(e), 1 + ((c.Intentos.Count - 2) / 2), e.Config.CiclosMuerteSubita)
            : null;

    /// <summary>Lo dicho en el cara a cara. Texto y puntos solo de respuestas reveladas: va también al tablero (ADR 0009).</summary>
    private static List<IntentoVista> IntentosDe(EstadoPartida e) =>
        (e.CaraACara?.Intentos ?? []).Select(i =>
        {
            var respuesta = i.Numero is int n && e.Reveladas.Contains(n) ? Motor.BuscarRespuesta(e, n) : null;
            return new IntentoVista(i.Equipo, i.Jugador, i.Numero is null, respuesta?.Numero, respuesta?.Texto, respuesta?.Puntos);
        }).ToList();

    private static EquipoVista EquipoDe(EstadoPartida e, Equipo equipo) => new(
        e.Config.De(equipo).Nombre,
        e.Marcador.De(equipo),
        e.EnControl == equipo && e.Fase is Fase.Control or Fase.Robo or Fase.FinRonda,
        JugadorVisible(e, equipo),
        e.Config.AvatarDe(equipo),
        e.Config.ColorDe(equipo));

    private static string? JugadorVisible(EstadoPartida e, Equipo equipo) => e.Fase switch
    {
        Fase.CaraACara or Fase.Desempate when e.CaraACara?.Paso is not PasoCara.Sorteo =>
            Motor.JugadorDeCara(e, equipo),
        Fase.Control when e.EnControl == equipo => Motor.JugadorEnTurno(e, equipo),
        _ => null,
    };

    /// <summary>Reloj corriendo, congelado en pausa, o en 0:00 si hay aviso (R-CTL-04).</summary>
    private static RelojVista? RelojDe(EstadoPartida e)
    {
        if (e.Reloj is { } r)
        {
            return new RelojVista(r.Tipo, r.Vence.ToUnixTimeMilliseconds(), null, e.MasTiempoUsado);
        }

        if (e.Pausa?.RelojCongelado is { } c)
        {
            return new RelojVista(c.Tipo, null, (long?)e.Pausa.RestanteReloj?.TotalMilliseconds, e.MasTiempoUsado);
        }

        return e.AvisoPendiente && TipoDeAviso(e) is TipoReloj tipo ? new RelojVista(tipo, null, 0, e.MasTiempoUsado) : null;
    }

    private static TipoReloj? TipoDeAviso(EstadoPartida e) => e.Fase switch
    {
        Fase.CaraACara or Fase.Desempate => TipoReloj.CaraACara,
        Fase.Control => TipoReloj.Turno,
        Fase.Robo => TipoReloj.Robo,
        _ => null,
    };

    /// <summary>D-45: en el cara a cara y el desempate el tablero muestra la pregunta solo si el staff la mostró con el ojo;
    /// en las demás fases, desde que se leyó (<see cref="EstadoPartida.PreguntaMostrada"/>).</summary>
    private static bool PreguntaEnTablero(EstadoPartida e) =>
        e.Pregunta is not null && (e.Fase is Fase.CaraACara or Fase.Desempate ? e.PreguntaEnTablero : e.PreguntaMostrada);

    private static PreguntaVista? PreguntaDe(EstadoPartida e) =>
        e.Pregunta is { } p ? new PreguntaVista(p.Categoria, p.Texto) : null;

    /// <summary>ADR 0009: sin texto ni puntos si no está revelada; las que faltaron y el staff mostró en el fin de ronda (R-BAN-03, D-38), texto con 0 puntos.</summary>
    private static List<CasillaVista> CasillasTablero(EstadoPartida e) =>
        (e.Pregunta?.Respuestas ?? []).Select(r =>
            e.Reveladas.Contains(r.Numero) ? new CasillaVista(r.Numero, true, r.Texto, r.Puntos)
            : e.RestantesMostradas.Contains(r.Numero) ? new CasillaVista(r.Numero, false, r.Texto, 0)
            : new CasillaVista(r.Numero, false, null, null)).ToList();

    private static List<CasillaVista> CasillasCompletas(EstadoPartida e) =>
        (e.Pregunta?.Respuestas ?? [])
            .Select(r => new CasillaVista(r.Numero, e.Reveladas.Contains(r.Numero), r.Texto, r.Puntos))
            .ToList();

    private static string Nombre(EstadoPartida e, Equipo equipo) => e.Config.De(equipo).Nombre;

    /// <summary>Lo que ve el tablero al deshacer: genérico, porque la descripción puede nombrar una respuesta
    /// que vuelve a estar oculta (ADR 0009, R-DSH-04).</summary>
    public const string DeshacerEnTablero = "Se deshizo la última acción";

    private static string? AvisoTablero(EstadoPartida e)
    {
        if (e.Anuncio is not null)
        {
            return e.Anuncio.StartsWith(Motor.PrefijoDeshacer, StringComparison.Ordinal) ? DeshacerEnTablero : e.Anuncio;
        }

        if (e.Pausa is { } pausa)
        {
            return pausa.Tipo switch
            {
                TipoPausa.Sistema => "Pausa: esperando al árbitro",
                TipoPausa.Recuperada => "Pausa: en un momento seguimos",
                _ => "Pausa",
            };
        }

        return e.Fase switch
        {
            Fase.Robo => "¡Robo!",
            Fase.Control when e.EnControl is Equipo eq => $"Responde: {Motor.JugadorEnTurno(e, eq) ?? Nombre(e, eq)}",
            Fase.Desempate when e.CaraACara?.Paso == PasoCara.Sorteo => "¡Volado!",
            Fase.PreguntasAgotadas => "Un momento…",
            Fase.Terminada when e.Ganador is Equipo g => $"¡Ganan {Nombre(e, g)}!",
            Fase.Abandonada => "Partida terminada",
            _ => null,
        };
    }

    private static string? AvisoStaff(EstadoPartida e, int libres)
    {
        if (e.Anuncio is not null)
        {
            return e.Anuncio;
        }

        if (e.Pausa is not null)
        {
            return "En pausa: toca Reanudar cuando estén listos.";
        }

        if (e.AvisoPendiente)
        {
            return e.Fase switch
            {
                Fase.Control => "Se acabó el tiempo: ¿Dar más tiempo o Sí, marcar X?",
                Fase.Robo => "Se acabó el tiempo del robo: ¿Acertó o Falló?",
                _ => "Se acabó el tiempo: ¿No está o Dar más tiempo?",
            };
        }

        return e.Fase switch
        {
            Fase.CaraACara when e.CaraACara is { Paso: PasoCara.MuerteSubita, CambioPendiente: true } =>
                "Nadie le atina: ¿cambiamos de pregunta o seguimos con esta?",
            Fase.CaraACara when e.CaraACara?.Paso == PasoCara.MuerteSubita =>
                $"Muerte súbita: responde {Motor.JugadorDeCara(e, Motor.EquipoQueHabla(e)) ?? Nombre(e, Motor.EquipoQueHabla(e))}.",
            Fase.Desempate when e.CaraACara?.Paso == PasoCara.Sorteo => "Siguen empatados: lanza la moneda.",
            Fase.PreguntasAgotadas => libres > 0
                ? "Se agotaron las preguntas: elige una."
                : "Se agotaron las preguntas: sigan con la hoja impresa.",
            Fase.FinRonda when e.Beneficiario is Equipo b => $"Reparto hecho: {Nombre(e, b)} se lleva {e.Banco}.",
            _ => null,
        };
    }
}
