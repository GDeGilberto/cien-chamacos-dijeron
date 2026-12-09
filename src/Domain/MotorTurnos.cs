namespace CienChamacos.Domain;

/// <summary>Turnos del equipo con el control (R-CTL-*) y robo (R-ROB-*).</summary>
public sealed partial class Motor
{
    private static bool EnTurno(EstadoPartida e) => e.Fase == Fase.Control && e.EnControl is not null;

    /// <summary>R-CTL-03: corren 5 s desde "Ya repetí" (lo manda el staff, D-02).</summary>
    private static Rechazo? EmpezarTurno(Salida s)
    {
        var e = s.Estado;
        if (!EnTurno(e) || e.PasoControl != PasoControl.EsperaYaRepeti)
        {
            return Invalido("No hay un turno esperando \"Ya repetí\".");
        }

        s.Accion("Ya repitió");
        s.Emitir(new YaRepetiMarcado { En = s.Ahora });
        s.IniciarReloj(TipoReloj.Turno, e.Config.Tiempos.Turno);
        return null;
    }

    /// <summary>R-CTL-01: acierto y pasa al siguiente; R-CTL-08: con todas reveladas, fin de ronda sin robo.</summary>
    private static Rechazo? RevelarEnTurno(Salida s, int numero)
    {
        var e = s.Estado;
        if (!EnTurno(e))
        {
            return Invalido("No hay un turno en curso.");
        }

        if (RevisarNumero(e, numero) is { } malo)
        {
            return malo;
        }

        var respuesta = BuscarRespuesta(e, numero)!;
        s.Accion($"Reveló {respuesta.Texto}");
        s.CancelarReloj();
        s.Emitir(new RespuestaRevelada { En = s.Ahora, Numero = numero, Puntos = respuesta.Puntos * Multiplicador(e) });
        if (s.Estado.Reveladas.Count == e.Pregunta!.Respuestas.Count)
        {
            s.Emitir(new RondaCerrada { En = s.Ahora, Beneficiario = e.EnControl!.Value, Puntos = s.Estado.Banco });
        }

        return null;
    }

    /// <summary>R-CTL-04: la X la marca el staff (también antes del cero); R-CTL-07: con 3, robo con R10.</summary>
    private static Rechazo? PonerX(Salida s)
    {
        var e = s.Estado;
        if (!EnTurno(e))
        {
            return Invalido("No hay un turno en curso.");
        }

        s.Accion("Marcó X");
        s.CancelarReloj();
        s.Emitir(new XMarcada { En = s.Ahora });
        if (s.Estado.Xs >= 3)
        {
            s.Emitir(new RoboIniciado { En = s.Ahora });
            s.IniciarReloj(TipoReloj.Robo, e.Config.Tiempos.Robo);
        }

        return null;
    }

    /// <summary>R-CTL-06: sin X, responde otra vez y el R5 reinicia.</summary>
    private static Rechazo? AnotarRepetidaTurno(Salida s)
    {
        var e = s.Estado;
        if (!EnTurno(e) || e.PasoControl != PasoControl.Respondiendo)
        {
            return Invalido("Nadie está respondiendo.");
        }

        s.Accion("Repetida");
        s.Emitir(new RepetidaAnotada { En = s.Ahora });
        s.IniciarReloj(TipoReloj.Turno, e.Config.Tiempos.Turno);
        return null;
    }

    /// <summary>R-CAC-03, R-CTL-05, D-24: +5 s una vez por respuesta o turno, desde el aviso. En el robo no hay (R-ROB-02).</summary>
    private static Rechazo? ExtenderTiempo(Salida s)
    {
        var e = s.Estado;
        var tipo = Paso(e) is PasoCara.RespondePrimero or PasoCara.RespondeRival or PasoCara.MuerteSubita ? TipoReloj.CaraACara
            : EnTurno(e) && e.PasoControl == PasoControl.Respondiendo ? TipoReloj.Turno
            : (TipoReloj?)null;
        if (tipo is null || e.ModoManual || !e.AvisoPendiente || e.MasTiempoUsado)
        {
            return Invalido("\"Dar más tiempo\" solo una vez, cuando se acabó el tiempo.");
        }

        s.Accion("Dio más tiempo");
        s.Emitir(new MasTiempoDado { En = s.Ahora });
        s.IniciarReloj(tipo.Value, e.Config.Tiempos.MasTiempo);
        return null;
    }

    /// <summary>R-ROB-01, 04, 05: una sola respuesta; R-ROB-03, D-26: una ya revelada cuenta como Repetida.</summary>
    private static Rechazo? ContestarRobo(Salida s, int? numero)
    {
        var e = s.Estado;
        if (e.Fase != Fase.Robo || e.EnControl is not Equipo enControl)
        {
            return Invalido("No hay robo en curso.");
        }

        if (numero is int n && BuscarRespuesta(e, n) is null)
        {
            return DatosMal($"La respuesta {n} no existe.");
        }

        if (numero is int rep && e.Reveladas.Contains(rep))
        {
            return AnotarRepetidaRobo(s);
        }

        var respuesta = numero is int num ? BuscarRespuesta(e, num) : null;
        s.Accion(respuesta is null ? "Robo: falló" : $"Robo: {respuesta.Texto}");
        s.CancelarReloj();
        s.Emitir(new RoboRespondido { En = s.Ahora, Numero = numero, Puntos = (respuesta?.Puntos ?? 0) * Multiplicador(e) });
        s.Emitir(new RondaCerrada
        {
            En = s.Ahora,
            Beneficiario = respuesta is null ? enControl : enControl.Rival(),
            Puntos = s.Estado.Banco,
        });
        return null;
    }

    /// <summary>R-ROB-03, D-05: la respuesta única no se gasta y el R10 sigue corriendo.</summary>
    private static Rechazo? AnotarRepetidaRobo(Salida s)
    {
        if (s.Estado.Fase != Fase.Robo)
        {
            return Invalido("No hay robo en curso.");
        }

        s.Accion("Robo: Repetida");
        s.Emitir(new RepetidaAnotada { En = s.Ahora });
        return null;
    }

    /// <summary>R-PAU-01, R-PAU-04 (pausa del sistema = Pausar del rol Sistema, D-21), D-11: congela el reloj.</summary>
    private static Rechazo? PonerPausa(Salida s, Rol rol)
    {
        if (s.Estado.Fase == Fase.Preparando)
        {
            return Invalido("Antes de abrir la primera ronda no hay nada que pausar.");
        }

        var reloj = s.Estado.Reloj;
        var restante = reloj is null ? (long?)null : (long)Math.Max(0, (reloj.Vence - s.Ahora).TotalMilliseconds);
        s.Emitir(new PartidaPausada
        {
            En = s.Ahora,
            Tipo = rol == Rol.Sistema ? TipoPausa.Sistema : TipoPausa.Operativa,
            RestanteMs = restante,
        });
        if (reloj is not null)
        {
            s.Ordenar(new OrdenReloj(reloj.TimerId, reloj.Generacion, null));
        }

        return null;
    }

    /// <summary>R-PAU-02, R-PAU-05: el turno vuelve a esperar "Ya repetí"; el cara a cara, 5 s completos (D-03);
    /// el robo sigue con lo que quedaba, mínimo 5 s; un aviso pendiente se conserva (D-11).</summary>
    private static Rechazo? QuitarPausa(Salida s)
    {
        if (s.Estado.Pausa is not { } pausa)
        {
            return Invalido("La partida no está en pausa.");
        }

        var reloj = pausa.RelojCongelado;
        s.Emitir(new PartidaReanudada { En = s.Ahora, TurnoVuelveAEspera = reloj?.Tipo == TipoReloj.Turno });
        var tiempos = s.Estado.Config.Tiempos;
        if (reloj?.Tipo == TipoReloj.CaraACara)
        {
            s.IniciarReloj(TipoReloj.CaraACara, tiempos.CaraACara);
        }
        else if (reloj?.Tipo == TipoReloj.Robo)
        {
            var restante = pausa.RestanteReloj ?? (reloj.Vence - s.Ahora);
            s.IniciarReloj(TipoReloj.Robo, restante < tiempos.MinimoRoboAlReanudar ? tiempos.MinimoRoboAlReanudar : restante);
        }

        return null;
    }

    /// <summary>R-DSH-01 a 04: solo la última acción, no encadena, cancela el reloj en curso.</summary>
    private static Rechazo? DeshacerUltima(Salida s)
    {
        if (s.Estado.AntesDeUltimaAccion is null)
        {
            return Invalido("No hay nada que deshacer.");
        }

        var descripcion = s.Estado.UltimaAccion ?? "la última acción";
        s.CancelarReloj();
        s.Emitir(new AccionDeshecha { En = s.Ahora, Descripcion = descripcion });
        return null;
    }
}
