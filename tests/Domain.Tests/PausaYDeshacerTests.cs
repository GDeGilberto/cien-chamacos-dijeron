namespace CienChamacos.Domain.Tests;

public class PausaTests
{
    [Fact]
    public void R_PAU_01_la_pausa_operativa_congela_el_reloj()
    {
        var j = Juego.EnRonda1().ControlDeA().Y(C.X()).En(0).Y(C.YaRepeti());
        var reloj = j.Estado.Reloj!;

        j.En(2).Y(C.Pausar());

        var e = j.Estado;
        Assert.Equal(TipoPausa.Operativa, e.Pausa!.Tipo);
        Assert.Equal(TimeSpan.FromSeconds(3), e.Pausa.RestanteReloj);
        Assert.Equal(reloj, e.Pausa.RelojCongelado);
        Assert.Null(e.Reloj);
        Assert.Contains(new OrdenReloj(reloj.TimerId, reloj.Generacion, null), j.Ultima.Relojes);
        Assert.Equal("Pausa", j.Tablero.Aviso);
        Assert.Equal(3000, j.Tablero.Comun.Reloj!.RestanteMs);
        Assert.Equal(TipoPausa.Operativa, j.Tablero.Comun.Pausa);
    }

    [Fact]
    public void R_PAU_01_la_pausa_del_sistema_o_recuperada_solo_la_quita_el_staff()
    {
        var j = Juego.EnRonda1().Y(C.Pausar() with { Rol = Rol.Sistema });
        Assert.Equal(TipoPausa.Sistema, j.Estado.Pausa!.Tipo);
        j.Rechazado(C.Reanudar() with { Rol = Rol.Presentador }, CodigoRechazo.NoPermitido);
        j.Rechazado(C.Reanudar() with { Rol = Rol.Sistema }, CodigoRechazo.NoPermitido);

        j.Recupera(); // ya estaba en pausa: se conserva la del sistema
        Assert.Empty(j.Ultima.Eventos);
        Assert.Equal(TipoPausa.Sistema, j.Estado.Pausa!.Tipo);

        var k = Juego.EnRonda1().Recupera();
        Assert.Equal(TipoPausa.Recuperada, k.Estado.Pausa!.Tipo);
        k.Rechazado(C.Reanudar() with { Rol = Rol.Presentador }, CodigoRechazo.NoPermitido);

        j.Y(C.Reanudar());
        Assert.Null(j.Estado.Pausa);
        j.Rechazado(C.Reanudar(), CodigoRechazo.EstadoInvalido);
    }

    [Fact]
    public void R_PAU_02_un_turno_vuelve_a_esperar_ya_repeti_y_conserva_el_mas_tiempo()
    {
        var j = Juego.EnRonda1().ControlDeA().En(0).Y(C.YaRepeti()).Vence().En(6).Y(C.MasTiempo()).En(8).Y(C.Pausar());

        j.En(68).Y(C.Reanudar());

        Assert.Equal(PasoControl.EsperaYaRepeti, j.Estado.PasoControl);
        Assert.Null(j.Estado.Reloj);
        Assert.Empty(j.Ultima.Relojes);
        Assert.True(j.Estado.MasTiempoUsado);
        j.Y(C.YaRepeti()).Vence();
        j.Rechazado(C.MasTiempo(), CodigoRechazo.EstadoInvalido);
    }

    [Fact]
    public void R_PAU_02_el_robo_sigue_con_lo_que_quedaba()
    {
        var j = Juego.EnRonda1().En(0).RoboDeB().En(3).Y(C.Pausar());

        j.En(100).Y(C.Reanudar());

        Assert.Equal(Fase.Robo, j.Estado.Fase);
        Assert.Equal(j.EnSegundo(107), j.Estado.Reloj!.Vence);
        Assert.Equal([new OrdenReloj(Motor.R10, j.Estado.Reloj.Generacion, j.EnSegundo(107))], j.Ultima.Relojes);
    }

    [Fact]
    public void R_PAU_02_el_robo_reanuda_con_minimo_5_s()
    {
        var j = Juego.EnRonda1().En(0).RoboDeB().En(8).Y(C.Pausar());

        j.En(100).Y(C.Reanudar());

        Assert.Equal(j.EnSegundo(105), j.Estado.Reloj!.Vence);
    }

    [Fact]
    public void R_PAU_02_el_cara_a_cara_reanuda_con_5_s_completos()
    {
        var j = Juego.EnRonda1().En(0).Y(C.Primero(Equipo.A)).En(2).Y(C.Pausar());

        j.En(50).Y(C.Reanudar());

        Assert.Equal(PasoCara.RespondePrimero, j.Estado.CaraACara!.Paso);
        Assert.Equal(j.EnSegundo(55), j.Estado.Reloj!.Vence);
    }

    [Fact]
    public void R_PAU_02_un_aviso_pendiente_se_conserva_sin_reloj()
    {
        var j = Juego.EnRonda1().En(0).RoboDeB().Vence().Y(C.Pausar());

        j.En(100).Y(C.Reanudar());

        Assert.True(j.Estado.AvisoPendiente);
        Assert.Null(j.Estado.Reloj);
        Assert.Equal(Fase.Robo, j.Estado.Fase);
    }

    [Fact]
    public void R_PAU_03_en_pausa_solo_se_acepta_reanudar_o_terminar()
    {
        var j = Juego.EnRonda1().ControlDeA().Y(C.Pausar());

        j.Rechazado(C.Revelar(2), CodigoRechazo.EstadoInvalido);
        j.Rechazado(C.X(), CodigoRechazo.EstadoInvalido);
        j.Rechazado(C.Primero(Equipo.A), CodigoRechazo.EstadoInvalido);
        j.Rechazado(C.Deshacer(), CodigoRechazo.EstadoInvalido);
        j.Rechazado(C.Pausar(), CodigoRechazo.EstadoInvalido);
        Assert.Equal([nameof(Reanudar), nameof(TerminarPartida)], j.Staff.ComandosPermitidos);
        Assert.False(j.Staff.PuedeDeshacer);
    }

    [Fact]
    public void R_PAU_04_si_se_cae_el_staff_el_sistema_pausa_con_lo_que_quedaba()
    {
        var j = Juego.EnRonda1().ControlDeA().En(0).Y(C.YaRepeti());
        var reloj = j.Estado.Reloj!;

        j.En(1).Y(C.Pausar() with { Rol = Rol.Sistema });

        Assert.Equal(TipoPausa.Sistema, j.Estado.Pausa!.Tipo);
        Assert.Equal(TimeSpan.FromSeconds(4), j.Estado.Pausa.RestanteReloj);
        Assert.Equal("Pausa: esperando al staff", j.Tablero.Aviso);
        var tarde = j.En(5).Manda(C.Vencido(reloj.TimerId, reloj.Generacion));
        Assert.Empty(tarde.Eventos);
        Assert.Equal(TipoPausa.Sistema, j.Estado.Pausa.Tipo); // sigue en pausa hasta Reanudar
    }

    [Fact]
    public void R_PAU_05_tras_reiniciar_queda_en_pausa_recuperada_sin_relojes()
    {
        var j = Juego.EnRonda1().En(-3).RoboDeB(); // R10 vence en t = 7
        var reloj = j.Estado.Reloj!;

        j.En(0).Recupera();

        Assert.Equal(TipoPausa.Recuperada, j.Estado.Pausa!.Tipo);
        Assert.Empty(j.Ultima.Relojes);
        Assert.Null(j.Estado.Reloj);
        Assert.Empty(j.En(7).Manda(C.Vencido(reloj.TimerId, reloj.Generacion)).Eventos);

        j.En(12).Y(C.Reanudar());

        Assert.Equal(j.EnSegundo(17), j.Estado.Reloj!.Vence);
    }

    [Fact]
    public void R_PAU_05_recuperar_una_partida_terminada_no_hace_nada()
    {
        var j = Juego.EnRonda1().Y(C.Terminar());

        j.Recupera();

        Assert.Empty(j.Ultima.Eventos);
        Assert.Null(j.Estado.Pausa);
    }
}

public class DeshacerTests
{
    [Fact]
    public void R_DSH_01_deshacer_un_revelar_vuelve_al_aviso_del_mismo_jugador()
    {
        var j = Juego.EnRonda1().Y(C.Primero(Equipo.A)).Y(C.Cara(3)).Y(C.Cara(null)).Y(C.Revelar(1));
        Assert.Equal(46, j.Estado.Banco);
        Assert.Equal("Ana", j.JugadorEnTurno);
        j.Y(C.YaRepeti()).Y(C.Revelar(2));
        Assert.True(j.Staff.PuedeDeshacer);
        Assert.Equal("Reveló PONCHE", j.Staff.UltimaAccion);

        j.Y(C.Deshacer());

        var e = j.Estado;
        Assert.DoesNotContain(2, e.Reveladas);
        Assert.Equal(46, e.Banco);
        Assert.Equal("Ana", j.JugadorEnTurno);
        Assert.Equal(PasoControl.Respondiendo, e.PasoControl);
        Assert.True(e.AvisoPendiente);
        Assert.Null(e.Reloj);
    }

    [Fact]
    public void R_DSH_01_no_se_deshace_lo_de_una_ronda_cerrada()
    {
        var j = Juego.EnRonda1().RondaRapida(Equipo.A).Y(C.Siguiente());

        j.Rechazado(C.Deshacer(), CodigoRechazo.EstadoInvalido);
    }

    [Fact]
    public void R_DSH_02_no_se_deshace_despues_de_un_reloj_vencido()
    {
        var j = Juego.EnRonda1().En(0).RoboDeB().Vence();

        j.Rechazado(C.Deshacer(), CodigoRechazo.EstadoInvalido);
    }

    [Fact]
    public void R_DSH_02_el_cierre_automatico_de_la_ronda_se_puede_deshacer()
    {
        var j = Juego.EnRonda1().RoboDeB().Y(C.Robo(4));
        Assert.True(j.Staff.PuedeDeshacer);
        Assert.Equal(new Marcador(0, 82), j.Estado.Marcador);

        j.Y(C.Deshacer());

        var e = j.Estado;
        Assert.Equal(Fase.Robo, e.Fase);
        Assert.Equal(new Marcador(0, 0), e.Marcador);
        Assert.Equal(70, e.Banco);
        Assert.False(e.RestantesReveladas);
        Assert.Null(e.Beneficiario);
        Assert.DoesNotContain(4, e.Reveladas);
    }

    [Fact]
    public void R_DSH_02_no_se_deshace_un_reparto_corregido()
    {
        var j = Juego.EnRonda1().RoboDeB().Y(C.Robo(null)).Y(C.Corregir(Equipo.B));

        j.Rechazado(C.Deshacer(), CodigoRechazo.EstadoInvalido);
    }

    [Fact]
    public void R_DSH_02_no_se_deshace_un_ajuste_de_marcador()
    {
        var j = Juego.EnRonda1().RoboDeB().Y(C.Robo(null)).Y(C.Ajustar(Equipo.B, 10, "ajuste de prueba"));

        j.Rechazado(C.Deshacer(), CodigoRechazo.EstadoInvalido);
    }

    [Fact]
    public void R_DSH_03_deshacer_la_tercera_x_cancela_el_reloj_del_robo()
    {
        var j = Juego.EnRonda1().ControlDeA().Y(C.Revelar(2)).Y(C.Revelar(3)).Y(C.X()).Y(C.X()).En(-1).Y(C.YaRepeti());
        var jugador = j.JugadorEnTurno;
        j.En(0).Y(C.X());
        var r10 = j.Estado.Reloj!;
        Assert.Equal(j.EnSegundo(10), r10.Vence);

        j.En(4).Y(C.Deshacer());

        var e = j.Estado;
        Assert.Equal(2, e.Xs);
        Assert.Equal(Fase.Control, e.Fase);
        Assert.True(e.AvisoPendiente);
        Assert.Equal(jugador, j.JugadorEnTurno);
        Assert.Equal(70, e.Banco);
        Assert.Null(e.Reloj);
        Assert.Contains(new OrdenReloj(Motor.R10, r10.Generacion, null), j.Ultima.Relojes);
        Assert.Empty(j.En(30).Manda(C.Vencido(r10.TimerId, r10.Generacion)).Eventos);
    }

    [Fact]
    public void R_DSH_04_aviso_en_las_tres_pantallas_y_sin_encadenar()
    {
        var j = Juego.EnRonda1().ControlDeA().Y(C.Revelar(2));

        j.Y(C.Deshacer());

        Assert.Equal("Se deshizo la última acción", j.Tablero.Aviso); // el tablero no ve el detalle (ADR 0009)
        Assert.Equal("Se deshizo: Reveló PONCHE", j.Staff.Aviso);
        Assert.Equal("Se deshizo: Reveló PONCHE", j.Presentador.Siguiente);
        Assert.False(j.Staff.PuedeDeshacer);
        j.Rechazado(C.Deshacer(), CodigoRechazo.EstadoInvalido);

        j.Y(C.X());
        Assert.Null(j.Estado.Anuncio);
    }

    [Fact]
    public void R_DSH_04_pausar_y_reanudar_no_cuentan_como_ultima_accion()
    {
        var j = Juego.EnRonda1().ControlDeA().Y(C.Revelar(2)).Y(C.Pausar()).Y(C.Reanudar());

        j.Y(C.Deshacer());

        Assert.DoesNotContain(2, j.Estado.Reveladas);
    }

    [Fact]
    public void R_DSH_01_deshacer_el_marcar_primero_vuelve_a_botones_y_respeta_el_modo_manual()
    {
        var j = Juego.EnRonda1().Y(C.Primero(Equipo.A)).Y(C.Manual(true));

        j.Y(C.Deshacer());

        Assert.Equal(PasoCara.EsperandoBoton, j.Estado.CaraACara!.Paso);
        Assert.True(j.Estado.ModoManual);
        Assert.Null(j.Estado.Reloj);
    }
}
