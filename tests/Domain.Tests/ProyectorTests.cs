namespace CienChamacos.Domain.Tests;

public class ProyectorTests
{
    [Fact]
    public void ADR_0009_el_tablero_no_trae_texto_ni_puntos_sin_revelar_y_el_staff_si()
    {
        var j = Juego.EnRonda1().Y(C.Primero(Equipo.A)).Y(C.Cara(3));

        var tablero = j.Tablero.Casillas;
        var staff = j.Staff.Casillas;

        Assert.Equal(6, tablero.Count);
        Assert.Equal(new CasillaVista(3, true, "BUÑUELOS", 16), tablero[2]);
        Assert.All(tablero.Where(c => c.Numero != 3), c => Assert.True(c.Texto is null && c.Puntos is null));
        Assert.All(staff, c => Assert.NotNull(c.Texto));
        Assert.Equal(6, j.Presentador.Casillas.Count(c => c.Texto is not null));
    }

    [Fact]
    public void ADR_0009_la_pregunta_del_tablero_aparece_al_marcar_primero()
    {
        var j = Juego.EnRonda1();
        Assert.Null(j.Tablero.Pregunta);
        Assert.NotNull(j.Staff.Pregunta);
        Assert.NotNull(j.Presentador.Pregunta);

        j.Y(C.Primero(Equipo.B));

        Assert.Equal("Nombra algo que se come en una posada mexicana", j.Tablero.Pregunta!.Texto);
    }

    [Fact]
    public void Guion_del_presentador_al_pasar_al_rival()
    {
        var j = Juego.EnRonda1().Y(C.Primero(Equipo.A)).Y(C.Cara(2));

        Assert.Equal(
            "Muy bien, Luis: ponche, 24 puntos. Las Pozoleras, ¿podrá Carmen superarlo?",
            j.Presentador.Guion);
    }

    [Fact]
    public void Guion_en_cada_momento_de_la_ronda()
    {
        var j = Juego.Nuevo();
        Assert.Contains("preparando", j.Presentador.Guion);
        Assert.Contains("EMPEZAR", j.Presentador.Siguiente);

        j.Y(C.Empezar());
        Assert.Contains("Los Tamaleros contra Las Pozoleras", j.Presentador.Guion);
        Assert.Contains("ronda 1", j.Presentador.Siguiente);

        j.Y(C.Siguiente());
        Assert.Equal("Ronda 1. Pasen al frente Luis y Carmen. Manos en la mesa… ¡escuchen bien!", j.Presentador.Guion);
        Assert.Contains("botón", j.Presentador.Siguiente);

        j.Y(C.Primero(Equipo.A));
        Assert.Equal("¡Luis fue primero! ¿Qué contestas?", j.Presentador.Guion);
        j.Vence();
        Assert.Equal("¡Se acabó el tiempo, Luis!", j.Presentador.Guion);

        j.Y(C.Cara(null));
        Assert.Equal("No está. Las Pozoleras: Carmen, ¡te toca!", j.Presentador.Guion);
        j.Vence();
        Assert.Equal("¡Se acabó el tiempo, Carmen!", j.Presentador.Guion);

        j.Y(C.Cara(null));
        Assert.EndsWith("Ciclo 2 de 3.", j.Presentador.Guion);

        j.Y(C.Primero(Equipo.A)).Y(C.Cara(1));
        Assert.Equal("Luis, repite la pregunta en voz alta.", j.Presentador.Guion);
        Assert.Contains("Ya repetí", j.Presentador.Siguiente);
        j.Y(C.YaRepeti());
        Assert.Equal("Luis, ¿qué contestas?", j.Presentador.Guion); // el puntero de turnos es independiente (D-09)
        j.Vence();
        Assert.Equal("¡Se acabó el tiempo, Luis!", j.Presentador.Guion);

        j.Y(C.X()).Y(C.X()).Y(C.X());
        Assert.Equal("¡Tres equis! Las Pozoleras, pónganse de acuerdo: con una sola respuesta se roban 30 puntos.",
            j.Presentador.Guion);
        Assert.NotNull(j.Presentador.Siguiente);
        j.Vence();
        Assert.Equal("¡Se acabó el tiempo! Las Pozoleras, ¿cuál es su respuesta?", j.Presentador.Guion);

        j.Y(C.Robo(null));
        Assert.Equal("¡Los Tamaleros se lleva 30 puntos!", j.Presentador.Guion);
        Assert.Contains("confirma", j.Presentador.Siguiente);

        j.Y(C.Confirmar());
        Assert.Equal("Así va el marcador: Los Tamaleros 30, Las Pozoleras 0.", j.Presentador.Guion);
        Assert.Contains("próxima ronda", j.Presentador.Siguiente);

        j.Y(C.Pausar());
        Assert.Contains("pausa", j.Presentador.Guion);
        Assert.Contains("reanude", j.Presentador.Siguiente);
        Assert.Contains("Reanudar", j.Staff.Aviso);
    }

    [Fact]
    public void Guion_y_avisos_en_las_fases_especiales()
    {
        var j = Juego.EnRonda1().LlegaAlTope().LlegaAlTope();
        Assert.Contains("Nadie le atinó", j.Presentador.Guion);

        var agotadas = Juego.EnRonda1(preguntas: Datos.Banco(8));
        for (var r = 0; r < 2; r++)
        {
            agotadas.LlegaAlTope().LlegaAlTope().Y(C.Asignar(Equipo.A)).RondaRapidaDesdeControl().Y(C.Siguiente());
        }

        agotadas.LlegaAlTope();
        Assert.Equal(Fase.PreguntasAgotadas, agotadas.Estado.Fase);
        Assert.Contains("hoja impresa", agotadas.Staff.Aviso);
        Assert.Empty(agotadas.Staff.PreguntasLibres);
        Assert.Contains("escogiendo otra pregunta", agotadas.Presentador.Guion);
        Assert.Equal("Un momento…", agotadas.Tablero.Aviso);
        Assert.Null(agotadas.Presentador.Siguiente);

        var desempate = Juego.EmpateEn200().Y(C.Siguiente());
        Assert.StartsWith("Desempate.", desempate.Presentador.Guion);
        desempate.LlegaAlTope().LlegaAlTope();
        Assert.Contains("volado", desempate.Presentador.Guion);
        Assert.Contains("moneda", desempate.Staff.Aviso);

        var gano = Juego.EmpateEn200().Y(C.Siguiente()).Y(C.Primero(Equipo.B)).Y(C.Cara(1));
        Assert.Equal("¡Felicidades, Las Pozoleras! Ganaron con 200 puntos.", gano.Presentador.Guion);

        var abandonada = Juego.EnRonda1().Y(C.Terminar());
        Assert.Contains("Gracias por jugar", abandonada.Presentador.Guion);
    }

    [Fact]
    public void Vista_comun_con_ronda_marcador_y_control()
    {
        var j = Juego.EnRonda(3).ControlDeA();

        var comun = j.Staff.Comun;

        Assert.Equal(new RondaVista(3, 4, 2), comun.Ronda);
        Assert.Equal(new EquipoVista(Datos.Tamaleros, 60, true, "Luis"), comun.A);
        Assert.Equal(new EquipoVista(Datos.Pozoleras, 0, false, null), comun.B);
        Assert.Equal(60, comun.Banco);
        Assert.Equal(j.Estado.TurnoId, comun.TurnoId);
        Assert.Null(Juego.Nuevo().Tablero.Comun.Ronda);
    }

    [Fact]
    public void Pausa_recuperada_muestra_el_reloj_congelado_sin_restante()
    {
        var j = Juego.EnRonda1().RoboDeB().Recupera();

        Assert.Equal("Pausa: en un momento seguimos", j.Tablero.Aviso);
        Assert.Equal(new RelojVista(TipoReloj.Robo, null, null, false), j.Tablero.Comun.Reloj);
    }
}

internal static class JuegoExtensiones
{
    /// <summary>Desde el control: 3 X, robo fallado y reparto confirmado.</summary>
    public static Juego RondaRapidaDesdeControl(this Juego j) =>
        j.Y(C.X()).Y(C.X()).Y(C.X()).Y(C.Robo(null)).Y(C.Confirmar());
}
