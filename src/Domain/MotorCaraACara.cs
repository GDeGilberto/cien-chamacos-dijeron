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
        if (paso is not (PasoCara.RespondePrimero or PasoCara.RespondeRival))
        {
            return Invalido("Nadie está respondiendo en el cara a cara.");
        }

        if (numero is int n && RevisarNumero(e, n) is { } malo)
        {
            return malo;
        }

        var cara = e.CaraACara!;
        var equipo = paso == PasoCara.RespondePrimero ? cara.Primero!.Value : cara.Primero!.Value.Rival();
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
            AmbosFallaron(s); // R-CAC-08, R-CAC-09
        }
        else
        {
            // R-CAC-05: gana la de más puntos; R-CAC-06: si el primero falló, gana el rival.
            var ganaRival = (puntosRival ?? -1) > (puntosPrimero ?? -1);
            Resolver(s, ganaRival ? equipo : cara.Primero!.Value);
        }

        return null;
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

    /// <summary>R-CAC-08: siguiente pareja; en el ciclo 3, R-CAC-09 / R-DES-03 / R-PRG-03.</summary>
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
            // 2.º tope: en la ronda elige el staff; en el desempate, moneda.
            s.Emitir(e.EnDesempate ? new SorteoPedido { En = s.Ahora } : new EleccionDeControlPedida { En = s.Ahora });
            return;
        }

        var (cola, origen) = e.EnDesempate
            ? (e.Desempates, OrigenPregunta.Desempate)
            : (e.Reemplazos, OrigenPregunta.Reemplazo);
        if (cola.IsEmpty)
        {
            s.Emitir(new PreguntasSeAgotaron { En = s.Ahora }); // R-PRG-03
        }
        else
        {
            s.Emitir(new PreguntaCambiada { En = s.Ahora, PreguntaId = cola[0], Origen = origen });
        }
    }

    /// <summary>R-CAC-09 (EligeControl) y R-GEN-04 (modo manual, con la ronda abierta; D-29).</summary>
    private static Rechazo? DarControl(Salida s, Equipo equipo)
    {
        var e = s.Estado;
        var eligeControl = e.Fase == Fase.CaraACara && Paso(e) == PasoCara.EligeControl;
        var manual = e.ModoManual && e.Ronda > 0
            && e.Fase is Fase.CaraACara or Fase.Control or Fase.Robo or Fase.PreguntasAgotadas;
        if (!eligeControl && !manual)
        {
            return Invalido("Ahora no se puede asignar el control.");
        }

        s.Accion($"Asignó el control a {NombreDe(e, equipo)}");
        s.CancelarReloj();
        s.Emitir(new ControlGanado { En = s.Ahora, Equipo = equipo });
        return null;
    }
}
