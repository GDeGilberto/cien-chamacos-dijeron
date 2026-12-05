namespace CienChamacos.Domain;

/// <summary>Inicio, rondas, final, banco y modo manual.</summary>
public sealed partial class Motor
{
    /// <summary>R-PRE-03, R-PRG-02, D-14, D-20: aparta rondas + 2 de reemplazo + 2 de desempate, en orden.
    /// La partida queda en la pantalla "Reglas" (fase Preparando, ronda 0; D-28).</summary>
    private static Rechazo? Empezar(Salida s)
    {
        var e = s.Estado;
        if (e.Fase != Fase.Preparando || e.Empezada)
        {
            return Invalido("La partida ya empezó.");
        }

        var rondas = e.Config.Multiplicadores.Count;
        var necesarias = rondas + PreguntasDeReemplazo + PreguntasDeDesempate;
        var validas = e.Preguntas.Where(p => ReglasDePregunta.Validar(p) is null).Select(p => p.Id).ToList();
        if (rondas < 1 || validas.Count < necesarias)
        {
            return new Rechazo(
                CodigoRechazo.PreguntasInsuficientes,
                $"Hacen falta {necesarias} preguntas y hay {validas.Count}.");
        }

        s.Emitir(new PartidaEmpezada
        {
            En = s.Ahora,
            Rondas = validas.Take(rondas).ToList(),
            Reemplazos = validas.Skip(rondas).Take(PreguntasDeReemplazo).ToList(),
            Desempates = validas.Skip(rondas + PreguntasDeReemplazo).Take(PreguntasDeDesempate).ToList(),
        });
        return null;
    }

    /// <summary>R-GEN-01, R-FIN-01, R-DES-01: abre la siguiente ronda, el desempate o termina.</summary>
    private static Rechazo? AbrirSiguiente(Salida s)
    {
        var e = s.Estado;
        var primera = e.Fase == Fase.Preparando && e.Empezada;
        var trasReparto = e.Fase == Fase.FinRonda && e.Repartida;
        if (!primera && !trasReparto)
        {
            return Invalido("Primero hay que empezar o confirmar el reparto.");
        }

        if (e.Ronda < e.PreguntasDeRonda.Count)
        {
            s.Emitir(new RondaAbierta { En = s.Ahora, Ronda = e.Ronda + 1, PreguntaId = e.PreguntasDeRonda[e.Ronda] });
        }
        else if (e.Marcador.A != e.Marcador.B)
        {
            var ganador = e.Marcador.A > e.Marcador.B ? Equipo.A : Equipo.B;
            s.Emitir(new PartidaGanada { En = s.Ahora, Ganador = ganador, Forma = FormaDeGanar.Puntos });
        }
        else
        {
            s.Emitir(new DesempateAbierto { En = s.Ahora, PreguntaId = e.Desempates[0] });
        }

        return null;
    }

    /// <summary>R-FIN-02: Abandonada, sin ganador; también desde una pausa.</summary>
    private static Rechazo? Terminar(Salida s)
    {
        s.CancelarReloj();
        s.Emitir(new PartidaAbandonada { En = s.Ahora });
        return null;
    }

    /// <summary>R-GEN-04: al activarlo se cancela el reloj en curso; al quitarlo no arranca ninguno (D-29).</summary>
    private static Rechazo? CambiarModo(Salida s, bool activo)
    {
        if (s.Estado.ModoManual == activo)
        {
            return Invalido(activo ? "El modo manual ya está activo." : "El modo manual ya está apagado.");
        }

        if (activo)
        {
            s.CancelarReloj();
        }

        s.Emitir(new ModoManualCambiado { En = s.Ahora, Activo = activo });
        return null;
    }

    /// <summary>Revisadas que no se han usado ni están reservadas (R-PRG-03).</summary>
    public static IReadOnlyList<Pregunta> PreguntasLibres(EstadoPartida e)
    {
        ArgumentNullException.ThrowIfNull(e);
        return e.Preguntas
            .Where(p => !e.Usadas.Contains(p.Id) && !e.Reservadas.Any(r => r.Id == p.Id))
            .Where(p => ReglasDePregunta.Validar(p) is null)
            .ToList();
    }

    /// <summary>R-PRG-03: el staff elige a mano; vuelve el cara a cara con ciclo 1.</summary>
    private static Rechazo? ElegirOtra(Salida s, string preguntaId)
    {
        var e = s.Estado;
        if (e.Fase != Fase.PreguntasAgotadas)
        {
            return Invalido("Solo se elige pregunta cuando se agotaron.");
        }

        var pregunta = PreguntasLibres(e).FirstOrDefault(p => p.Id == preguntaId);
        if (pregunta is null)
        {
            return DatosMal($"La pregunta {preguntaId} no está libre.");
        }

        s.Accion($"Eligió la pregunta {pregunta.Id}");
        s.Emitir(new PreguntaCambiada { En = s.Ahora, PreguntaId = pregunta.Id, Origen = OrigenPregunta.Elegida });
        return null;
    }

    /// <summary>R-DES-03, D-14, D-31: la moneda sale del commandId y queda en el log.</summary>
    private static Rechazo? Sortear(Salida s, Guid commandId)
    {
        var e = s.Estado;
        if (e.Fase != Fase.Desempate || e.CaraACara?.Paso != PasoCara.Sorteo)
        {
            return Invalido("Solo hay moneda en el sorteo del desempate.");
        }

        var resultado = Moneda.Lanzar(commandId);
        s.Emitir(new MonedaLanzada { En = s.Ahora, Semilla = commandId.ToString(), Resultado = resultado });
        s.Emitir(new PartidaGanada { En = s.Ahora, Ganador = resultado, Forma = FormaDeGanar.Moneda });
        return null;
    }

    /// <summary>R-BAN-02, D-13: sin equipo, lo propuesto; con equipo, el mismo banco para ese equipo.</summary>
    private static Rechazo? Repartir(Salida s, Equipo? equipo)
    {
        var e = s.Estado;
        if (e.Fase != Fase.FinRonda || e.Repartida || e.Propuesta is not Equipo propuesta)
        {
            return Invalido("No hay reparto por confirmar.");
        }

        s.Emitir(new RepartoConfirmado { En = s.Ahora, Equipo = equipo ?? propuesta, Puntos = e.Banco });
        return null;
    }

    /// <summary>R-BAN-03: se muestran y valen 0.</summary>
    private static Rechazo? MostrarRestantes(Salida s)
    {
        var e = s.Estado;
        if (e.Fase != Fase.FinRonda || !e.Repartida || e.RestantesReveladas)
        {
            return Invalido("Las restantes se revelan una vez, después del reparto.");
        }

        s.Emitir(new RestantesReveladas { En = s.Ahora });
        return null;
    }

    /// <summary>R-BAN-04, D-15: solo con el reparto confirmado (o en modo manual, R-GEN-04); motivo obligatorio.</summary>
    private static Rechazo? AjustarPuntos(Salida s, Equipo equipo, int puntos, string motivo)
    {
        var e = s.Estado;
        if (!(e.Fase == Fase.FinRonda && e.Repartida) && !e.ModoManual)
        {
            return Invalido("El marcador se ajusta en el fin de ronda, ya repartido.");
        }

        if (string.IsNullOrWhiteSpace(motivo) || puntos == 0)
        {
            return DatosMal("El ajuste necesita puntos distintos de 0 y un motivo.");
        }

        s.Emitir(new MarcadorAjustado { En = s.Ahora, Equipo = equipo, Puntos = puntos, Motivo = motivo.Trim() });
        return null;
    }
}
