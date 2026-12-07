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
        if (!primera && e.Fase != Fase.FinRonda)
        {
            return Invalido("Primero hay que empezar o cerrar la ronda.");
        }

        if (e.RestantesPorMostrar > 0)
        {
            return Invalido("Faltan respuestas por mostrar en el tablero.");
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

    /// <summary>R-BAN-02, D-13: corrige el reparto que ya hizo el servidor. Solo en FinRonda, con un equipo distinto
    /// del beneficiario actual; se puede repetir mientras siga el fin de ronda.</summary>
    private static Rechazo? Repartir(Salida s, Equipo? equipo)
    {
        var e = s.Estado;
        if (e.Fase != Fase.FinRonda || e.Beneficiario is not Equipo actual)
        {
            return Invalido("Solo se corrige el reparto en el fin de ronda.");
        }

        if (equipo is not Equipo nuevo)
        {
            return Invalido("El reparto ya se hizo: para corregirlo indica a qué equipo darle el banco.");
        }

        if (nuevo == actual)
        {
            return Invalido("Ese equipo ya tiene el banco.");
        }

        s.Emitir(new RepartoCorregido { En = s.Ahora, De = actual, A = nuevo, Puntos = e.Banco });
        return null;
    }

    /// <summary>R-BAN-03, D-38: el staff muestra una respuesta que faltó (vale 0). No es una acción deshacible: el
    /// Deshacer sigue valiendo para el cierre de la ronda y, al deshacerlo, vuelven a ocultarse.</summary>
    private static Rechazo? MostrarRestante(Salida s, int numero)
    {
        var e = s.Estado;
        if (e.Fase != Fase.FinRonda)
        {
            return Invalido("Las respuestas que faltaron se muestran en el fin de ronda.");
        }

        if (BuscarRespuesta(e, numero) is null)
        {
            return DatosMal($"La respuesta {numero} no existe.");
        }

        if (e.Reveladas.Contains(numero) || e.RestantesMostradas.Contains(numero))
        {
            return DatosMal($"La respuesta {numero} ya está en el tablero.");
        }

        s.Emitir(new RestanteRevelada { En = s.Ahora, Numero = numero });
        return null;
    }

    /// <summary>R-BAN-03, D-38: muestra todas las que faltan, en orden. Sin ninguna pendiente → <see cref="CodigoRechazo.EstadoInvalido"/>.</summary>
    private static Rechazo? MostrarRestantes(Salida s)
    {
        var e = s.Estado;
        if (e.Fase != Fase.FinRonda)
        {
            return Invalido("Las respuestas que faltaron se muestran en el fin de ronda.");
        }

        var pendientes = Pendientes(e);
        if (pendientes.Count == 0)
        {
            return Invalido("No falta ninguna respuesta por mostrar.");
        }

        foreach (var numero in pendientes)
        {
            s.Emitir(new RestanteRevelada { En = s.Ahora, Numero = numero });
        }

        return null;
    }

    /// <summary>Números de las respuestas que ni salieron ni se han mostrado, en orden (D-38).</summary>
    public static IReadOnlyList<int> Pendientes(EstadoPartida e)
    {
        ArgumentNullException.ThrowIfNull(e);
        return e.Fase != Fase.FinRonda
            ? []
            : (e.Pregunta?.Respuestas ?? [])
                .Select(r => r.Numero)
                .Where(n => !e.Reveladas.Contains(n) && !e.RestantesMostradas.Contains(n))
                .Order()
                .ToList();
    }

    /// <summary>R-BAN-04, D-15: solo en el fin de ronda, ya repartido (o en modo manual, R-GEN-04); motivo obligatorio.</summary>
    private static Rechazo? AjustarPuntos(Salida s, Equipo equipo, int puntos, string motivo)
    {
        var e = s.Estado;
        if (e.Fase != Fase.FinRonda && !e.ModoManual)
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
