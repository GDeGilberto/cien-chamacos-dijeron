namespace CienChamacos.Domain.Tests;

public class CaraACaraTests
{
    [Fact]
    public void R_CAC_01_marcar_primero_abre_la_respuesta_de_A_con_R5()
    {
        var j = Juego.EnRonda1();
        Assert.Null(j.Tablero.Pregunta);
        var turno = j.Estado.TurnoId;

        j.En(0).Y(C.Primero(Equipo.A));

        var e = j.Estado;
        Assert.Equal(PasoCara.RespondePrimero, e.CaraACara!.Paso);
        Assert.Equal(Equipo.A, e.CaraACara.Primero);
        Assert.Equal("Luis", j.Tablero.Comun.A.JugadorEnTurno);
        Assert.Equal(Equipo.A, j.Tablero.Comun.PrimeroEnCara);
        Assert.Null(j.Tablero.Pregunta); // en el cara a cara la pregunta solo va al tablero con el ojo (D-45)
        Assert.Equal(TipoReloj.CaraACara, e.Reloj!.Tipo);
        Assert.Equal(j.EnSegundo(5), e.Reloj.Vence);
        Assert.Contains(new OrdenReloj(Motor.R5, e.Reloj.Generacion, j.EnSegundo(5)), j.Ultima.Relojes);
        Assert.True(e.TurnoId > turno);
    }

    [Fact]
    public void R_CAC_02_otra_vez_repite_el_duelo_con_la_misma_pregunta_y_pareja()
    {
        var j = Juego.EnRonda1();

        j.Y(C.OtraVez());

        var e = j.Estado;
        Assert.Equal(PasoCara.EsperandoBoton, e.CaraACara!.Paso);
        Assert.Equal("P1", e.Pregunta!.Id);
        Assert.Equal(1, e.CaraACara.Ciclo);
        Assert.Equal("Luis", Motor.JugadorDeCara(e, Equipo.A));
        Assert.Equal("Carmen", Motor.JugadorDeCara(e, Equipo.B));
        Assert.Equal(0, e.Banco);
        Assert.Equal(0, e.Xs);
        Assert.Null(e.Reloj);
        Assert.Equal("¡Otra vez!", j.Tablero.Aviso);
    }

    [Fact]
    public void R_CAC_03_al_vencer_el_R5_el_staff_recibe_aviso_y_nada_se_decide_solo()
    {
        var j = Juego.EnRonda1().En(0).Y(C.Primero(Equipo.A));

        j.Vence();

        Assert.Equal(5, j.T);
        Assert.True(j.Estado.AvisoPendiente);
        Assert.Equal(PasoCara.RespondePrimero, j.Estado.CaraACara!.Paso);
        Assert.Contains("No está", j.Staff.Aviso);
        Assert.Contains(nameof(DarMasTiempo), j.Staff.ComandosPermitidos);
        Assert.Equal(0, j.Tablero.Comun.Reloj!.RestanteMs);
    }

    [Fact]
    public void R_CAC_03_dar_mas_tiempo_da_un_R5_nuevo_una_sola_vez()
    {
        var j = Juego.EnRonda1().En(0).Y(C.Primero(Equipo.A));
        j.Rechazado(C.MasTiempo(), CodigoRechazo.EstadoInvalido); // con el reloj corriendo no aplica (D-24)
        j.Vence();

        j.En(6).Y(C.MasTiempo());

        Assert.Equal(j.EnSegundo(11), j.Estado.Reloj!.Vence);
        Assert.True(j.Tablero.Comun.Reloj!.MasTiempoUsado);
        j.Vence();
        j.Rechazado(C.MasTiempo(), CodigoRechazo.EstadoInvalido);
    }

    [Fact]
    public void R_CAC_04_si_el_primero_da_la_1_el_control_es_suyo()
    {
        var j = Juego.EnRonda1().Y(C.Primero(Equipo.A));
        var reloj = j.Estado.Reloj!;

        j.Y(C.Cara(1));

        var e = j.Estado;
        Assert.Contains(1, e.Reveladas);
        Assert.Equal(30, e.Banco);
        Assert.Equal(Fase.Control, e.Fase);
        Assert.Equal(Equipo.A, e.EnControl);
        Assert.Equal(PasoControl.EsperaYaRepeti, e.PasoControl);
        Assert.Null(e.Reloj);
        Assert.Contains(new OrdenReloj(reloj.TimerId, reloj.Generacion, null), j.Ultima.Relojes);
        Assert.DoesNotContain(j.Log, ev => ev is RespuestaCara { Equipo: Equipo.B });
    }

    [Fact]
    public void R_CAC_05_si_el_primero_no_dio_la_1_contesta_el_rival()
    {
        var j = Juego.EnRonda1().Y(C.Primero(Equipo.A));
        var viejo = j.Estado.Reloj!.Generacion;

        j.Y(C.Cara(3));

        Assert.Equal(16, j.Estado.Banco);
        Assert.Equal(PasoCara.RespondeRival, j.Estado.CaraACara!.Paso);
        Assert.Equal("Carmen", j.Tablero.Comun.B.JugadorEnTurno);
        Assert.True(j.Estado.Reloj!.Generacion > viejo);
        Assert.Equal(TipoReloj.CaraACara, j.Estado.Reloj.Tipo);
    }

    [Fact]
    public void R_CAC_05_rival_con_mas_puntos_gana_el_control()
    {
        var j = Juego.EnRonda1().Y(C.Primero(Equipo.A)).Y(C.Cara(3));

        j.Y(C.Cara(2));

        Assert.Equal(40, j.Estado.Banco);
        Assert.Equal(Equipo.B, j.Estado.EnControl);
        Assert.Equal(Fase.Control, j.Estado.Fase);
    }

    [Fact]
    public void R_CAC_05_rival_con_menos_puntos_deja_el_control_al_primero()
    {
        var j = Juego.EnRonda1().Y(C.Primero(Equipo.A)).Y(C.Cara(3));

        j.Y(C.Cara(4));

        Assert.Equal(28, j.Estado.Banco);
        Assert.Equal(Equipo.A, j.Estado.EnControl);
    }

    [Fact]
    public void R_CAC_05_rival_no_esta_deja_el_control_al_primero_sin_X()
    {
        var j = Juego.EnRonda1().Y(C.Primero(Equipo.A)).Y(C.Cara(3));

        j.Y(C.Cara(null));

        Assert.Equal(16, j.Estado.Banco);
        Assert.Equal(Equipo.A, j.Estado.EnControl);
        Assert.Equal(0, j.Estado.Xs);
    }

    [Fact]
    public void R_CAC_06_si_falla_el_primero_y_acierta_el_rival_el_control_es_del_rival()
    {
        var j = Juego.EnRonda1().Y(C.Primero(Equipo.A));

        j.Y(C.Cara(null)).Y(C.Cara(6));

        Assert.Equal(8, j.Estado.Banco);
        Assert.Equal(Equipo.B, j.Estado.EnControl);
        Assert.Equal(0, j.Estado.Xs);
    }

    [Fact]
    public void R_CAC_07_repetida_del_rival_contesta_otra_vez_con_5_s_nuevos()
    {
        var j = Juego.EnRonda1().En(0).Y(C.Primero(Equipo.A)).En(1).Y(C.Cara(3));
        var viejo = j.Estado.Reloj!.Generacion;

        j.En(4).Y(C.RepetidaCara()); // le quedaban 2 s

        Assert.Equal(16, j.Estado.Banco);
        Assert.Equal(0, j.Estado.Xs);
        Assert.Equal(PasoCara.RespondeRival, j.Estado.CaraACara!.Paso);
        Assert.Equal(j.EnSegundo(9), j.Estado.Reloj!.Vence);
        Assert.True(j.Estado.Reloj.Generacion > viejo);
    }

    [Fact]
    public void R_CAC_07_repetida_sin_nada_revelado_o_responder_una_revelada_se_rechaza()
    {
        var j = Juego.EnRonda1().Y(C.Primero(Equipo.A));
        j.Rechazado(C.RepetidaCara(), CodigoRechazo.EstadoInvalido);
        j.Y(C.Cara(null));
        j.Rechazado(C.RepetidaCara(), CodigoRechazo.EstadoInvalido);

        var k = Juego.EnRonda1().Y(C.Primero(Equipo.A)).Y(C.Cara(3));
        k.Rechazado(C.Cara(3), CodigoRechazo.DatosInvalidos);
        k.Rechazado(C.Cara(7), CodigoRechazo.DatosInvalidos);
    }

    [Fact]
    public void R_CAC_13_si_fallan_los_dos_en_la_ronda_entra_la_muerte_subita_con_la_misma_pregunta()
    {
        var j = Juego.EnRonda1().Y(C.Primero(Equipo.A)).Y(C.Cara(null));

        j.Y(C.Cara(null));

        var e = j.Estado;
        Assert.Equal(PasoCara.MuerteSubita, e.CaraACara!.Paso);
        Assert.Equal(1, e.CaraACara.Ciclo);
        Assert.Equal("P1", e.Pregunta!.Id);
        Assert.Equal(Equipo.A, Motor.EquipoQueHabla(e)); // sigue quien ganó el botón: A, B, A, B…
        Assert.Equal(TipoReloj.CaraACara, e.Reloj!.Tipo);
        Assert.Equal(0, e.Banco);
        Assert.Equal(0, e.Xs);
        Assert.Equal(["P5", "P6"], e.Reemplazos); // la ronda ya no gasta reemplazos (D-46)
        Assert.Contains("Muerte súbita", j.Presentador.Guion);
        Assert.Contains("Muerte súbita", j.Staff.Aviso);
    }

    [Fact]
    public void R_CAC_13_el_primero_en_acertar_se_lleva_el_control_y_el_banco()
    {
        var j = Juego.EnRonda1().MuerteSubita();

        j.Y(C.Cara(2)); // habla A y acierta PONCHE (24)

        var e = j.Estado;
        Assert.Equal(Fase.Control, e.Fase);
        Assert.Equal(Equipo.A, e.EnControl);
        Assert.Equal(24, e.Banco);
        Assert.Contains(2, e.Reveladas);
        Assert.Null(e.CaraACara);
    }

    [Fact]
    public void R_CAC_13_alternan_sin_pausa_desde_el_duelo_hasta_que_alguien_acierte()
    {
        var j = Juego.EnRonda1().MuerteSubita(); // A fue primero y falló, B falló
        Assert.Equal(Equipo.A, Motor.EquipoQueHabla(j.Estado));

        j.Y(C.Cara(null));
        Assert.Equal(PasoCara.MuerteSubita, j.Estado.CaraACara!.Paso);
        Assert.Equal(Equipo.B, Motor.EquipoQueHabla(j.Estado));
        Assert.Equal(TipoReloj.CaraACara, j.Estado.Reloj!.Tipo);

        j.Y(C.Cara(null));
        Assert.Equal(Equipo.A, Motor.EquipoQueHabla(j.Estado));
        j.Y(C.Cara(null));
        Assert.Equal(Equipo.B, Motor.EquipoQueHabla(j.Estado));

        j.Y(C.Cara(3)); // B acierta

        Assert.Equal(Equipo.B, j.Estado.EnControl);
        Assert.Equal(Fase.Control, j.Estado.Fase);
        Assert.Equal(0, j.Estado.Xs); // fallar en la muerte súbita no cuenta como X
    }

    [Fact]
    public void R_CAC_13_al_vencer_el_R5_el_staff_decide_y_puede_dar_mas_tiempo()
    {
        var j = Juego.EnRonda1().En(0).MuerteSubita();

        j.Vence();

        Assert.True(j.Estado.AvisoPendiente);
        Assert.Equal(PasoCara.MuerteSubita, j.Estado.CaraACara!.Paso);
        Assert.Contains(nameof(DarMasTiempo), j.Staff.ComandosPermitidos);

        j.Y(C.MasTiempo());
        Assert.False(j.Estado.AvisoPendiente);
        Assert.Equal(Equipo.A, Motor.EquipoQueHabla(j.Estado));
    }

    [Fact]
    public void R_CAC_13_no_se_puede_marcar_primero_ni_repetir_el_duelo_en_la_muerte_subita()
    {
        var j = Juego.EnRonda1().MuerteSubita();

        j.Rechazado(C.Primero(Equipo.B), CodigoRechazo.EstadoInvalido);
        j.Rechazado(C.OtraVez(), CodigoRechazo.EstadoInvalido);
    }

    [Fact]
    public void R_CAC_13_deshacer_devuelve_el_turno_al_equipo_anterior()
    {
        var j = Juego.EnRonda1().MuerteSubita().Y(C.Cara(null));
        Assert.Equal(Equipo.B, Motor.EquipoQueHabla(j.Estado));

        j.Y(C.Deshacer());

        Assert.Equal(Equipo.A, Motor.EquipoQueHabla(j.Estado));
        Assert.Equal(PasoCara.MuerteSubita, j.Estado.CaraACara!.Paso);
    }

    [Fact]
    public void R_CAC_13_al_resolverse_la_fila_del_cara_a_cara_avanza_una_vez()
    {
        var j = Juego.EnRonda1().ControlPorMuerteSubita(Equipo.A);

        Assert.Equal(Equipo.A, j.Estado.EnControl);
        Assert.Equal("Ana", Motor.JugadorDeCara(j.Estado, Equipo.A));
        Assert.Equal("Diana", Motor.JugadorDeCara(j.Estado, Equipo.B));
    }

    [Fact]
    public void R_CAC_10_aciertos_al_banco_multiplicados_y_fallos_sin_X()
    {
        var j = Juego.EnRonda(3).Y(C.Primero(Equipo.A)).Y(C.Cara(3));

        j.Y(C.Cara(2));

        Assert.Equal(80, j.Estado.Banco);
        Assert.Equal(0, j.Estado.Xs);

        var k = Juego.EnRonda1().Y(C.Primero(Equipo.A)).Y(C.Cara(null));
        Assert.Equal(0, k.Estado.Xs);
    }

    [Fact]
    public void R_CAC_11_reiniciar_botones_cancela_el_R5_y_conserva_ciclo_y_pareja()
    {
        var j = Juego.EnRonda1().Y(C.Primero(Equipo.A));
        var reloj = j.Estado.Reloj!;

        j.Y(C.OtraVez());

        Assert.Null(j.Estado.Reloj);
        Assert.Contains(new OrdenReloj(reloj.TimerId, reloj.Generacion, null), j.Ultima.Relojes);
        Assert.Equal(PasoCara.EsperandoBoton, j.Estado.CaraACara!.Paso);
        Assert.Equal(1, j.Estado.CaraACara.Ciclo);
        Assert.Equal("Luis", Motor.JugadorDeCara(j.Estado, Equipo.A));
    }

    [Fact]
    public void R_CAC_11_otra_vez_despues_de_una_respuesta_se_rechaza()
    {
        var j = Juego.EnRonda1().Y(C.Primero(Equipo.A)).Y(C.Cara(3));

        j.Rechazado(C.OtraVez(), CodigoRechazo.EstadoInvalido);
    }

    [Fact]
    public void R_CAC_12_el_equipo_que_gana_el_control_juega_y_no_puede_pasar()
    {
        var j = Juego.EnRonda1().Y(C.Primero(Equipo.A)).Y(C.Cara(3)).Y(C.Cara(2));

        Assert.Equal(Fase.Control, j.Estado.Fase);
        Assert.Equal(Equipo.B, j.Estado.EnControl);
        Assert.Equal(PasoControl.EsperaYaRepeti, j.Estado.PasoControl);
        Assert.DoesNotContain(j.Staff.ComandosPermitidos, c => c.Contains("Pasar", StringComparison.Ordinal));
        j.Rechazado(C.Primero(Equipo.A), CodigoRechazo.EstadoInvalido);
    }
}
