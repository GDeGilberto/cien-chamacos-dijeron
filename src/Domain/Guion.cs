using System.Globalization;

namespace CienChamacos.Domain;

/// <summary>Frases cortas, en español de México, que el presentador lee en voz alta (P-PRE-*).</summary>
public static class Guion
{
    private static readonly CultureInfo Mx = CultureInfo.GetCultureInfo("es-MX");

    public static string Para(EstadoPartida e)
    {
        ArgumentNullException.ThrowIfNull(e);
        if (e.Pausa is not null)
        {
            return "Hacemos una pequeña pausa. ¡No se vayan, ahorita regresamos!";
        }

        return e.Fase switch
        {
            Fase.Preparando when !e.Empezada => "Estamos preparando el juego. En un momento empezamos.",
            Fase.Preparando => $"¡Bienvenidos a Cien Chamacos Dijeron! Hoy juegan {Nombre(e, Equipo.A)} contra {Nombre(e, Equipo.B)}.",
            Fase.CaraACara or Fase.Desempate => Cara(e),
            Fase.Control => Turno(e),
            Fase.Robo => Robo(e),
            Fase.FinRonda => FinRonda(e),
            Fase.PreguntasAgotadas => "Un momento, estamos escogiendo otra pregunta.",
            Fase.Terminada => Final(e),
            _ => "Hasta aquí llegamos hoy. ¡Gracias por jugar!",
        };
    }

    /// <summary>Qué sigue, para que el presentador no se adelante.</summary>
    public static string? Siguiente(EstadoPartida e)
    {
        ArgumentNullException.ThrowIfNull(e);
        if (e.Pausa is not null)
        {
            return "Espera a que el árbitro reanude.";
        }

        return e.Fase switch
        {
            Fase.Preparando when !e.Empezada => "Espera a que el árbitro toque EMPEZAR.",
            Fase.Preparando => "Explica las reglas; el árbitro abre la ronda 1.",
            Fase.CaraACara or Fase.Desempate when e.CaraACara?.Paso == PasoCara.EsperandoBoton =>
                "Lee la pregunta; el árbitro marca quién ganó el botón.",
            Fase.CaraACara or Fase.Desempate => "Repite la respuesta para que el árbitro la marque.",
            Fase.Control when e.ModoManual => "Escucha la respuesta; el árbitro la marca.",
            Fase.Control => "Cuando repita la pregunta, el árbitro toca \"Ya repetí\".",
            Fase.Robo => "Tienen una sola respuesta.",
            Fase.FinRonda => "Sigue la próxima ronda.",
            _ => null,
        };
    }

    private static string Nombre(EstadoPartida e, Equipo equipo) => e.Config.De(equipo).Nombre;

    private static string Quien(string? jugador, EstadoPartida e, Equipo equipo) => jugador ?? Nombre(e, equipo);

    private static string Cara(EstadoPartida e)
    {
        var c = e.CaraACara!;
        var prefijo = e.EnDesempate ? "Desempate. " : $"Ronda {e.Ronda}. ";
        switch (c.Paso)
        {
            case PasoCara.MuerteSubita:
                return MuerteSubita(e, c);
            case PasoCara.Sorteo:
                return "¡Seguimos empatados! Esto se decide con un volado.";
            case PasoCara.EsperandoBoton:
                var ciclo = c.Ciclo > 1 ? $" Ciclo {c.Ciclo} de {Motor.TopeDeCiclos}." : string.Empty;
                var a = Quien(Motor.JugadorDeCara(e, Equipo.A), e, Equipo.A);
                var b = Quien(Motor.JugadorDeCara(e, Equipo.B), e, Equipo.B);
                return $"{prefijo}Pasen al frente {a} y {b}. Manos en la mesa… ¡escuchen bien!{ciclo}";
            case PasoCara.RespondePrimero:
                var primero = Quien(Motor.JugadorDeCara(e, c.Primero!.Value), e, c.Primero.Value);
                return e.AvisoPendiente ? $"¡Se acabó el tiempo, {primero}!" : $"¡{primero} fue primero! ¿Qué contestas?";
            default:
                return Rival(e, c);
        }
    }

    private static string MuerteSubita(EstadoPartida e, CaraACaraEstado c)
    {
        var equipo = Motor.EquipoQueHabla(e);
        var jugador = Quien(Motor.JugadorDeCara(e, equipo), e, equipo);
        if (e.AvisoPendiente)
        {
            return $"¡Se acabó el tiempo, {jugador}!";
        }

        return c.Intentos.Count <= 2
            ? $"¡Muerte súbita! Nadie le atinó. El que acierte primero se queda con el control. {Nombre(e, equipo)}: {jugador}, ¡sigues tú!"
            : $"No está. {Nombre(e, equipo)}: {jugador}, ¡te toca!";
    }

    private static string Rival(EstadoPartida e, CaraACaraEstado c)
    {
        var rival = c.Primero!.Value.Rival();
        var jugador = Quien(Motor.JugadorDeCara(e, rival), e, rival);
        if (e.AvisoPendiente)
        {
            return $"¡Se acabó el tiempo, {jugador}!";
        }

        var intento = c.Intentos.FirstOrDefault();
        var respuesta = intento?.Numero is int n ? Motor.BuscarRespuesta(e, n) : null;
        return respuesta is null
            ? $"No está. {Nombre(e, rival)}: {jugador}, ¡te toca!"
            : $"Muy bien, {intento!.Jugador}: {respuesta.Texto.ToLower(Mx)}, {respuesta.Puntos} puntos. "
                + $"{Nombre(e, rival)}, ¿podrá {jugador} superarlo?";
    }

    private static string Turno(EstadoPartida e)
    {
        var equipo = e.EnControl!.Value;
        var jugador = Quien(Motor.JugadorEnTurno(e, equipo), e, equipo);
        return e.PasoControl switch
        {
            PasoControl.EsperaYaRepeti => $"{jugador}, repite la pregunta en voz alta.",
            _ when e.ModoManual => $"{jugador}, repite la pregunta y contesta.", // en manual no hay "Ya repetí" (R-GEN-04)
            _ when e.AvisoPendiente => $"¡Se acabó el tiempo, {jugador}!",
            _ => $"{jugador}, ¿qué contestas?",
        };
    }

    private static string Robo(EstadoPartida e)
    {
        var rival = Nombre(e, e.EnControl!.Value.Rival());
        return e.AvisoPendiente
            ? $"¡Se acabó el tiempo! {rival}, ¿cuál es su respuesta?"
            : $"¡Tres equis! {rival}, pónganse de acuerdo: con una sola respuesta se roban {e.Banco} puntos.";
    }

    private static string FinRonda(EstadoPartida e)
    {
        var marcador = $"Así va el marcador: {Nombre(e, Equipo.A)} {e.Marcador.A}, {Nombre(e, Equipo.B)} {e.Marcador.B}.";
        return e.Beneficiario is Equipo b ? $"¡{Nombre(e, b)} se lleva {e.Banco} puntos! {marcador}" : marcador;
    }

    private static string Final(EstadoPartida e)
    {
        var ganador = e.Ganador ?? Equipo.A;
        return e.FormaDeGanar == FormaDeGanar.Moneda
            ? $"¡La moneda decidió! Felicidades, {Nombre(e, ganador)}."
            : $"¡Felicidades, {Nombre(e, ganador)}! Ganaron con {e.Marcador.De(ganador)} puntos.";
    }
}
