namespace CienChamacos.Domain.Tests;

public class DesempateTests
{
    [Fact]
    public void R_DES_01_empate_al_final_abre_el_desempate_con_P7()
    {
        var j = Juego.EmpateEn200();
        Assert.Equal(new Marcador(200, 200), j.Estado.Marcador);

        j.Y(C.Siguiente());

        var e = j.Estado;
        Assert.Equal(Fase.Desempate, e.Fase);
        Assert.Equal("P7", e.Pregunta!.Id);
        Assert.Equal(1, e.CaraACara!.Ciclo);
        Assert.Equal(PasoCara.EsperandoBoton, e.CaraACara.Paso);
    }

    [Fact]
    public void R_DES_02_gana_quien_gana_el_duelo_sin_sumar_puntos()
    {
        var j = Juego.EmpateEn200().Y(C.Siguiente()).Y(C.Primero(Equipo.A)).Y(C.Cara(3));

        j.Y(C.Cara(2));

        var e = j.Estado;
        Assert.Equal(Fase.Terminada, e.Fase);
        Assert.Equal(Equipo.B, e.Ganador);
        Assert.Equal(FormaDeGanar.Desempate, e.FormaDeGanar);
        Assert.Equal(new Marcador(200, 200), e.Marcador);
        Assert.Equal(0, e.Banco);
        Assert.Null(e.EnControl);
    }

    [Fact]
    public void R_DES_02_con_el_atajo_gana_el_primero_sin_que_conteste_el_rival()
    {
        var j = Juego.EmpateEn200().Y(C.Siguiente()).Y(C.Primero(Equipo.A));

        j.Y(C.Cara(1));

        Assert.Equal(Fase.Terminada, j.Estado.Fase);
        Assert.Equal(Equipo.A, j.Estado.Ganador);
        Assert.Equal(new Marcador(200, 200), j.Estado.Marcador);
    }

    [Fact]
    public void R_DES_03_tope_en_P7_entra_P8_y_tope_en_P8_es_sorteo()
    {
        var j = Juego.EmpateEn200().Y(C.Siguiente());

        j.LlegaAlTope();
        Assert.Equal(Fase.Desempate, j.Estado.Fase);
        Assert.Equal("P8", j.Estado.Pregunta!.Id);
        Assert.Equal(1, j.Estado.CaraACara!.Ciclo);

        j.LlegaAlTope();
        Assert.Equal(PasoCara.Sorteo, j.Estado.CaraACara!.Paso);
        Assert.Equal([nameof(LanzarMoneda), nameof(Pausar), nameof(Deshacer), nameof(CambiarModoManual), nameof(TerminarPartida)],
            j.Staff.ComandosPermitidos);
        Assert.Equal("¡Volado!", j.Tablero.Aviso);
    }

    [Fact]
    public void R_DES_03_la_moneda_decide_con_el_commandId_y_queda_en_el_log()
    {
        var j = Juego.EmpateEn200().Y(C.Siguiente()).LlegaAlTope().LlegaAlTope();
        var semilla = Guid.Parse("6f1c2c1e-5a8e-4a52-9d7e-0f3b2b7c9a11");

        j.Y(C.Moneda(semilla));

        var esperado = Moneda.Lanzar(semilla);
        Assert.Equal(Fase.Terminada, j.Estado.Fase);
        Assert.Equal(esperado, j.Estado.Ganador);
        Assert.Equal(FormaDeGanar.Moneda, j.Estado.FormaDeGanar);
        Assert.Equal(new Marcador(200, 200), j.Estado.Marcador);
        var moneda = Assert.Single(j.Log.OfType<MonedaLanzada>());
        Assert.Equal(semilla.ToString(), moneda.Semilla);
        Assert.Equal(esperado, moneda.Resultado);
    }

    [Fact]
    public void R_DES_03_la_moneda_es_determinista_y_puede_caer_de_los_dos_lados()
    {
        var resultados = Enumerable.Range(1, 40).Select(i => new Guid(i, 7, 7, new byte[8])).Select(Moneda.Lanzar).ToList();

        Assert.Contains(Equipo.A, resultados);
        Assert.Contains(Equipo.B, resultados);
        Assert.Equal(Moneda.Lanzar(Guid.Empty), Moneda.Lanzar(Guid.Empty));
    }

    [Fact]
    public void R_DES_03_lanzar_moneda_fuera_del_sorteo_se_rechaza()
    {
        Juego.EmpateEn200().Y(C.Siguiente()).Rechazado(C.Moneda(), CodigoRechazo.EstadoInvalido);
    }
}

public class FinTests
{
    [Fact]
    public void R_FIN_01_gana_el_de_mas_puntos()
    {
        var j = Juego.EnRonda(4).RondaRapida(Equipo.A) // A 210
            .Y(C.Ajustar(Equipo.A, 40, "ajuste de prueba")).Y(C.Ajustar(Equipo.B, 236, "ajuste de prueba"));
        Assert.Equal(new Marcador(250, 236), j.Estado.Marcador);

        j.Y(C.Siguiente());

        Assert.Equal(Fase.Terminada, j.Estado.Fase);
        Assert.Equal(Equipo.A, j.Estado.Ganador);
        Assert.Equal("¡Ganan Los Tamaleros!", j.Tablero.Aviso);
        Assert.Contains("Felicidades, Los Tamaleros", j.Presentador.Guion);
        Assert.Empty(j.Staff.ComandosPermitidos);
    }

    [Fact]
    public void R_FIN_01_con_empate_hay_desempate()
    {
        var j = Juego.EmpateEn200();

        j.Y(C.Siguiente());

        Assert.Equal(Fase.Desempate, j.Estado.Fase);
        Assert.Null(j.Estado.Ganador);
    }

    [Fact]
    public void R_FIN_02_terminar_a_la_mitad_deja_la_partida_abandonada()
    {
        var j = Juego.EnRonda1().RoboDeB().Y(C.Robo(null)).Y(C.Confirmar()).Y(C.Ajustar(Equipo.B, 40, "ajuste de prueba"))
            .Y(C.Siguiente()).ControlDeA().Y(C.YaRepeti());
        var marcador = j.Estado.Marcador;
        var reloj = j.Estado.Reloj!;

        j.Y(C.Terminar());

        Assert.Equal(Fase.Abandonada, j.Estado.Fase);
        Assert.Equal(new Marcador(70, 40), marcador);
        Assert.Equal(marcador, j.Estado.Marcador);
        Assert.Null(j.Estado.Ganador);
        Assert.Null(j.Estado.Reloj);
        Assert.Contains(new OrdenReloj(reloj.TimerId, reloj.Generacion, null), j.Ultima.Relojes);
        j.Rechazado(C.X(), CodigoRechazo.EstadoInvalido);
        j.Rechazado(C.Terminar(), CodigoRechazo.EstadoInvalido);
        Assert.Equal("Partida terminada", j.Tablero.Aviso);
    }

    [Fact]
    public void R_FIN_02_tambien_se_termina_desde_una_pausa()
    {
        var j = Juego.EnRonda1().Y(C.Pausar());

        j.Y(C.Terminar());

        Assert.Equal(Fase.Abandonada, j.Estado.Fase);
        Assert.Null(j.Estado.Pausa);
    }
}
