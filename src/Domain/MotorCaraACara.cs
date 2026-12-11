namespace CienChamacos.Domain;

/// <summary>Cara a cara y desempate (R-CAC-*, R-DES-*). En el desempate "ganar el control" = ganar la partida.</summary>
public sealed partial class Motor
{
    private static bool EnCara(EstadoPartida e) => e.Fase is Fase.CaraACara or Fase.Desempate && e.CaraACara is not null;

    private static PasoCara? Paso(EstadoPartida e) => EnCara(e) ? e.CaraACara!.Paso : null;

    private static string NombreDe(EstadoPartida e, Equipo equipo) => e.Config.De(equipo).Nombre;

    /// <summary>R-CAC-01: el staff marca quién ganó el botón; arranca R5 (R-CAC-03, D-03).</summary>
    private static Rechazo? MarcarQuienFue(Salida s, Equipo equipo)
    {
        if (Paso(s.Estado) != PasoCara.EsperandoBoton)
        {
            return Invalido("Los botones no están abiertos.");
        }

        s.Accion($"Marcó primero a {NombreDe(s.Estado, equipo)}");
        s.Emitir(new PrimeroMarcado { En = s.Ahora, Equipo = equipo });
        s.IniciarReloj(TipoReloj.CaraACara, s.Estado.Config.Tiempos.CaraACara);
        return null;
    }

    /// <summary>D-45: el ojo de la pregunta. Solo con una pregunta abierta en el cara a cara o el desempate; no se deshace.</summary>
    private static Rechazo? AlternarPregunta(Salida s)
    {
        if (!EnCara(s.Estado) || s.Estado.Pregunta is null)
        {
            return Invalido("La pregunta solo se muestra u oculta en el cara a cara o el desempate.");
        }

        s.Emitir(new PreguntaEnTableroCambiada { En = s.Ahora, Visible = !s.Estado.PreguntaEnTablero });
        return null;
    }

    /// <summary>R-CAC-02, R-CAC-11, D-06: mismo ciclo y pareja; solo si nadie ha contestado.</summary>
    private static Rechazo? PedirOtraVez(Salida s)
    {
        var e = s.Estado;
        var paso = Paso(e);
        var nadieContesto = paso == PasoCara.EsperandoBoton
            || (paso == PasoCara.RespondePrimero && e.CaraACara!.Intentos.IsEmpty);
        if (!nadieContesto)
        {
            return Invalido("Ya contestó alguien: no se puede repetir el duelo.");
        }

        s.Accion("Otra vez");
        s.CancelarReloj();
        s.Emitir(new OtraVezPedida { En = s.Ahora });
        return null;
    }

    /// <summary>R-CAC-04 a 08, R-CAC-10, R-DES-02.</summary>
    private static Rechazo? ContestarCara(Salida s, int? numero)
    {
        var e = s.Estado;
        var paso = Paso(e);
        if (paso is not (PasoCara.RespondePrimero or PasoCara.RespondeRival or PasoCara.MuerteSubita))
        {
            return Invalido("Nadie está respondiendo en el cara a cara.");
        }

        if (e.CaraACara!.CambioPendiente)
        {
            return Invalido("Primero decide si cambias la pregunta.");
        }

        if (numero is int n && RevisarNumero(e, n) is { } malo)
        {
            return malo;
        }

        var cara = e.CaraACara!;
        var equipo = paso switch
        {
            PasoCara.RespondePrimero => cara.Primero!.Value,
            PasoCara.MuerteSubita => EquipoQueHabla(e),
            _ => cara.Primero!.Value.Rival(),
        };
        var respuesta = numero is int num ? BuscarRespuesta(e, num) : null;

        s.Accion(respuesta is null ? "Cara a cara: No está" : $"Cara a cara: {respuesta.Texto}");
        s.CancelarReloj();
        s.Emitir(new RespuestaCara
        {
            En = s.Ahora,
            Equipo = equipo,
            Jugador = JugadorDeCara(e, equipo) ?? NombreDe(e, equipo),
            Numero = numero,
            Puntos = (respuesta?.Puntos ?? 0) * Multiplicador(e), // R-CAC-10: los aciertos suman al banco
        });

        if (paso == PasoCara.MuerteSubita)
        {
            // R-CAC-13: el primero en acertar se lleva el control; si no, habla el otro equipo.
            if (respuesta is not null)
            {
                Resolver(s, equipo);
            }
            else if (TocaCambiarPregunta(e, cara.Intentos.Count + 1))
            {
                CambiarPreguntaDeMuerteSubita(s); // R-CAC-14
            }
            else if (TocaPreguntarAlStaff(e, cara.Intentos.Count + 1))
            {
                s.Emitir(new CambioDePreguntaPedido { En = s.Ahora }); // R-CAC-15, D-52: sin reloj hasta que el staff decida
            }
            else
            {
                s.IniciarReloj(TipoReloj.CaraACara, e.Config.Tiempos.CaraACara);
            }

            return null;
        }

        if (paso == PasoCara.RespondePrimero)
        {
            if (numero == 1)
            {
                Resolver(s, equipo); // R-CAC-04: atajo de la #1, el rival no contesta
            }
            else
            {
                s.IniciarReloj(TipoReloj.CaraACara, e.Config.Tiempos.CaraACara); // D-03: R5 del rival
            }

            return null;
        }

        var puntosPrimero = PuntosDe(e, cara.Intentos[0].Numero);
        var puntosRival = respuesta?.Puntos;
        if (puntosPrimero is null && puntosRival is null)
        {
            if (e.EnDesempate)
            {
                AmbosFallaron(s); // R-DES-03
            }
            else
            {
                s.Emitir(new MuerteSubitaIniciada { En = s.Ahora }); // R-CAC-13, D-46
                s.IniciarReloj(TipoReloj.CaraACara, e.Config.Tiempos.CaraACara);
            }
        }
        else
        {
            // R-CAC-05: gana la de más puntos; R-CAC-06: si el primero falló, gana el rival.
            var ganaRival = (puntosRival ?? -1) > (puntosPrimero ?? -1);
            Resolver(s, ganaRival ? equipo : cara.Primero!.Value);
        }

        return null;
    }

    /// <summary>R-CAC-13: la alternancia sigue sin pausa (primero, rival, primero…); tras los dos fallos del duelo vuelve a hablar quien ganó el botón.</summary>
    public static Equipo EquipoQueHabla(EstadoPartida e)
    {
        var cara = e.CaraACara!;
        return cara.Intentos.Count % 2 == 0 ? cara.Primero!.Value : cara.Primero!.Value.Rival();
    }

    /// <summary>R-CAC-14: opcional. Con N configurado, tras N ciclos completos de muerte súbita (2 respuestas falladas cada uno,
    /// además de las 2 del duelo) se cambia la pregunta. <paramref name="intentos"/> ya cuenta la que acaba de fallar.</summary>
    private static bool TocaCambiarPregunta(EstadoPartida e, int intentos) =>
        e.Config.CiclosMuerteSubita is int n && intentos == 2 + (2 * n);

    /// <summary>R-CAC-15, D-52: sin cambio automático configurado, cada 3 ciclos de muerte súbita sin acierto (6 respuestas falladas)
    /// el staff decide si cambia la pregunta. Solo se pregunta si queda un reemplazo.</summary>
    private static bool TocaPreguntarAlStaff(EstadoPartida e, int intentos) =>
        e.Config.CiclosMuerteSubita is null && !e.Reemplazos.IsEmpty
        && intentos > 2 && (intentos - 2) % (2 * CiclosParaPreguntar) == 0;

    /// <summary>R-CAC-15: el staff dijo "sí, cambiar pregunta".</summary>
    private static Rechazo? CambiarPorAviso(Salida s)
    {
        if (!HayAviso(s.Estado))
        {
            return Invalido("No hay un cambio de pregunta pendiente.");
        }

        s.Accion("Cambió la pregunta de la muerte súbita");
        s.CancelarReloj();
        CambiarPreguntaDeMuerteSubita(s);
        return null;
    }

    /// <summary>R-CAC-15: el staff dijo "seguir con esta"; vuelve a correr R5 y se preguntará de nuevo tras 3 ciclos más.</summary>
    private static Rechazo? SeguirPorAviso(Salida s)
    {
        if (!HayAviso(s.Estado))
        {
            return Invalido("No hay un cambio de pregunta pendiente.");
        }

        s.Emitir(new MuerteSubitaContinuada { En = s.Ahora });
        s.IniciarReloj(TipoReloj.CaraACara, s.Estado.Config.Tiempos.CaraACara);
        return null;
    }

    private static bool HayAviso(EstadoPartida e) =>
        e.Fase == Fase.CaraACara && e.CaraACara is { Paso: PasoCara.MuerteSubita, CambioPendiente: true };

    /// <summary>Se rota la pareja (se jugó un ciclo completo, D-27) y entra un reemplazo, otra vez con botones; sin reemplazos, R-PRG-03.</summary>
    private static void CambiarPreguntaDeMuerteSubita(Salida s)
    {
        s.Emitir(new ParejaRotada { En = s.Ahora });
        var reemplazos = s.Estado.Reemplazos;
        if (reemplazos.IsEmpty)
        {
            s.Emitir(new PreguntasSeAgotaron { En = s.Ahora });
        }
        else
        {
            s.Emitir(new PreguntaCambiada { En = s.Ahora, PreguntaId = reemplazos[0], Origen = OrigenPregunta.Reemplazo });
        }
    }

    private static int? PuntosDe(EstadoPartida e, int? numero) =>
        numero is int n ? BuscarRespuesta(e, n)?.Puntos : null;

    /// <summary>R-CAC-07, D-04: el rival dijo una ya revelada; contesta otra vez con 5 s nuevos.</summary>
    private static Rechazo? AnotarRepetidaCara(Salida s)
    {
        var e = s.Estado;
        if (Paso(e) != PasoCara.RespondeRival || e.Reveladas.IsEmpty)
        {
            return Invalido("Solo el rival puede repetir una respuesta ya revelada.");
        }

        s.Accion("Cara a cara: Repetida");
        s.Emitir(new RepetidaAnotada { En = s.Ahora });
        s.IniciarReloj(TipoReloj.CaraACara, e.Config.Tiempos.CaraACara);
        return null;
    }

    /// <summary>Alguien ganó el duelo: control (R-CAC-12) o, en el desempate, la partida (R-DES-02).</summary>
    private static void Resolver(Salida s, Equipo ganador)
    {
        s.Emitir(new ParejaRotada { En = s.Ahora });
        if (s.Estado.EnDesempate)
        {
            s.Emitir(new PartidaGanada { En = s.Ahora, Ganador = ganador, Forma = FormaDeGanar.Desempate });
        }
        else
        {
            s.Emitir(new ControlGanado { En = s.Ahora, Equipo = ganador });
        }
    }

    /// <summary>Solo el desempate (R-DES-03, R-PRG-03): en la ronda fallar los dos lleva a la muerte súbita (R-CAC-13).</summary>
    private static void AmbosFallaron(Salida s)
    {
        s.Emitir(new ParejaRotada { En = s.Ahora });
        if (s.Estado.CaraACara!.Ciclo < TopeDeCiclos)
        {
            s.Emitir(new CicloFallido { En = s.Ahora });
            return;
        }

        s.Emitir(new TopeAlcanzado { En = s.Ahora });
        var e = s.Estado;
        if (e.Topes >= 2)
        {
            s.Emitir(new SorteoPedido { En = s.Ahora });
            return;
        }

        if (e.Desempates.IsEmpty)
        {
            s.Emitir(new PreguntasSeAgotaron { En = s.Ahora });
        }
        else
        {
            s.Emitir(new PreguntaCambiada { En = s.Ahora, PreguntaId = e.Desempates[0], Origen = OrigenPregunta.Desempate });
        }
    }

    /// <summary>R-GEN-04 (modo manual, con la ronda abierta; D-29).</summary>
    private static Rechazo? DarControl(Salida s, Equipo equipo)
    {
        var e = s.Estado;
        var manual = e.ModoManual && e.Ronda > 0
            && e.Fase is Fase.CaraACara or Fase.Control or Fase.Robo or Fase.PreguntasAgotadas;
        if (!manual)
        {
            return Invalido("Ahora no se puede asignar el control.");
        }

        s.Accion($"Asignó el control a {NombreDe(e, equipo)}");
        s.CancelarReloj();
        s.Emitir(new ControlGanado { En = s.Ahora, Equipo = equipo });
        return null;
    }
}
