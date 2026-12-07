namespace CienChamacos.Domain.Tests;

public class ControlTests
{
    [Fact]
    public void R_CTL_01_la_rotacion_avanza_solo_con_revelar_o_marcar_x()
    {
        var j = Juego.EnRonda1().ControlDeA();
        var turnos = new List<string?> { j.JugadorEnTurno };

        j.Y(C.YaRepeti());
        Assert.Equal("Luis", j.JugadorEnTurno); // "Ya repetí" no mueve el puntero
        j.Y(C.Revelar(2));
        turnos.Add(j.JugadorEnTurno);
        j.Y(C.X());
        turnos.Add(j.JugadorEnTurno);
        j.Y(C.Revelar(3));
        turnos.Add(j.JugadorEnTurno);

        Assert.Equal(["Luis", "Ana", "Beto", "Luis"], turnos);
    }

    [Fact]
    public void R_CTL_01_la_rotacion_sigue_entre_rondas()
    {
        var j = Juego.EnRonda1().ControlDeA().Y(C.Revelar(2)).Y(C.X()).Y(C.X()).Y(C.X()); // 4 turnos: queda Ana
        j.Y(C.Robo(null)).Siguiente();
        j.RondaRapida(Equipo.B).Siguiente();

        j.ControlDeA();

        Assert.Equal(3, j.Estado.Ronda);
        Assert.Equal("Ana", j.JugadorEnTurno);
    }

    [Fact]
    public void R_CTL_02_equipo_de_una_persona_siempre_responde_ella()
    {
        var j = Juego.EnRonda1(Datos.Config(a: ["Luis"])).ControlDeA();

        for (var i = 0; i < 2; i++)
        {
            Assert.Equal("Luis", j.JugadorEnTurno);
            j.Y(C.X());
        }

        Assert.Equal("Luis", j.JugadorEnTurno);
    }

    [Fact]
    public void R_CTL_02_equipo_sin_integrantes_responde_con_su_nombre()
    {
        var j = Juego.EnRonda1(Datos.Config(a: [])).ControlDeA();

        Assert.Null(j.JugadorEnTurno);
        Assert.Null(j.Tablero.Comun.A.JugadorEnTurno);
        Assert.Equal("Responde: Los Tamaleros", j.Tablero.Aviso);
        Assert.Contains(j.Log, e => e is RespuestaCara { Jugador: Datos.Tamaleros });
    }

    [Fact]
    public void R_CTL_03_sin_ya_repeti_no_hay_reloj()
    {
        var j = Juego.EnRonda1().ControlDeA().En(60);

        Assert.Null(j.Estado.Reloj);
        Assert.False(j.Estado.AvisoPendiente);
        Assert.Equal(PasoControl.EsperaYaRepeti, j.Estado.PasoControl);
    }

    [Fact]
    public void R_CTL_03_ya_repeti_arranca_5_s()
    {
        var j = Juego.EnRonda1().ControlDeA();

        j.En(0).Y(C.YaRepeti());

        Assert.Equal(PasoControl.Respondiendo, j.Estado.PasoControl);
        Assert.Equal(TipoReloj.Turno, j.Estado.Reloj!.Tipo);
        Assert.Equal(j.EnSegundo(5), j.Estado.Reloj.Vence);
        j.Rechazado(C.YaRepeti(), CodigoRechazo.EstadoInvalido);
    }

    [Fact]
    public void R_CTL_04_el_aviso_por_tiempo_no_marca_la_X_solo()
    {
        var j = Juego.EnRonda1().ControlDeA().Y(C.X()).En(0).Y(C.YaRepeti());

        j.Vence();

        Assert.True(j.Estado.AvisoPendiente);
        Assert.Equal(1, j.Estado.Xs);
        Assert.Contains("Sí, marcar X", j.Staff.Aviso);
        Assert.Contains(nameof(DarMasTiempo), j.Staff.ComandosPermitidos);
        Assert.Equal(0, j.Tablero.Comun.Reloj!.RestanteMs);
        Assert.Null(j.Tablero.Comun.Reloj.VenceEpochMs);
    }

    [Fact]
    public void R_CTL_04_desde_el_aviso_marcar_x_pasa_al_siguiente()
    {
        var j = Juego.EnRonda1().ControlDeA().Y(C.X()).Y(C.YaRepeti()).Vence();
        Assert.Equal("Ana", j.JugadorEnTurno);

        j.Y(C.X());

        Assert.Equal(2, j.Estado.Xs);
        Assert.Equal("Beto", j.JugadorEnTurno);
        Assert.Equal(PasoControl.EsperaYaRepeti, j.Estado.PasoControl);
    }

    [Fact]
    public void R_CTL_04_la_X_antes_del_cero_se_acepta_y_cancela_el_R5()
    {
        var j = Juego.EnRonda1().ControlDeA().En(0).Y(C.YaRepeti());
        var reloj = j.Estado.Reloj!;

        j.En(2).Y(C.X());

        Assert.Equal(1, j.Estado.Xs);
        Assert.Null(j.Estado.Reloj);
        Assert.Contains(new OrdenReloj(reloj.TimerId, reloj.Generacion, null), j.Ultima.Relojes);
    }

    [Fact]
    public void R_CTL_05_dar_mas_tiempo_una_vez_por_turno()
    {
        var j = Juego.EnRonda1().ControlDeA().Y(C.X()).En(0).Y(C.YaRepeti()).Vence();

        j.En(6).Y(C.MasTiempo());

        Assert.Equal(PasoControl.Respondiendo, j.Estado.PasoControl);
        Assert.Equal(j.EnSegundo(11), j.Estado.Reloj!.Vence);
        j.Vence();
        j.Rechazado(C.MasTiempo(), CodigoRechazo.EstadoInvalido);

        j.Y(C.X()).Y(C.YaRepeti()).Vence(); // turno de Beto
        Assert.True(j.Manda(C.MasTiempo()).Aceptado);
    }

    [Fact]
    public void R_CTL_06_repetida_no_marca_X_y_reinicia_el_R5()
    {
        var j = Juego.EnRonda1().ControlDeA().Y(C.X()).En(0).Y(C.YaRepeti());

        j.En(3).Y(C.Repetida());

        Assert.Equal(1, j.Estado.Xs);
        Assert.Equal(30, j.Estado.Banco);
        Assert.Equal("Ana", j.JugadorEnTurno);
        Assert.Equal(j.EnSegundo(8), j.Estado.Reloj!.Vence);
    }

    [Fact]
    public void R_CTL_06_repetida_sin_ya_repeti_o_revelar_una_revelada_se_rechaza()
    {
        var j = Juego.EnRonda1().ControlDeA();

        j.Rechazado(C.Repetida(), CodigoRechazo.EstadoInvalido);
        j.Rechazado(C.Revelar(1), CodigoRechazo.DatosInvalidos);
        j.Rechazado(C.Revelar(9), CodigoRechazo.DatosInvalidos);
    }

    [Fact]
    public void R_CTL_07_tercera_x_abre_el_robo_con_reloj_de_10_s()
    {
        var j = Juego.EnRonda1().ControlDeA().Y(C.Revelar(2)).Y(C.Revelar(3)).Y(C.X()).Y(C.X())
            .En(0).Y(C.YaRepeti());
        var r5 = j.Estado.Reloj!;

        j.En(0).Y(C.X());

        var e = j.Estado;
        Assert.Equal(3, e.Xs);
        Assert.Equal(Fase.Robo, e.Fase);
        Assert.Equal(70, e.Banco);
        Assert.Equal(TipoReloj.Robo, e.Reloj!.Tipo);
        Assert.Equal(j.EnSegundo(10), e.Reloj.Vence);
        Assert.Equal(
            [new OrdenReloj(Motor.R5, r5.Generacion, null), new OrdenReloj(Motor.R10, e.Reloj.Generacion, j.EnSegundo(10))],
            j.Ultima.Relojes);
        Assert.Equal("¡Robo!", j.Tablero.Aviso);
    }

    [Fact]
    public void R_CTL_08_con_todas_reveladas_el_servidor_reparte_el_banco_al_equipo_en_control()
    {
        var j = Juego.EnRonda1().ControlDeA()
            .Y(C.Revelar(2)).Y(C.X()).Y(C.Revelar(3)).Y(C.Revelar(4)).Y(C.X()).Y(C.Revelar(5));
        Assert.Equal(92, j.Estado.Banco);
        j.Y(C.YaRepeti());

        j.Y(C.Revelar(6));

        var e = j.Estado;
        Assert.Equal(100, e.Banco);
        Assert.Null(e.Reloj);
        Assert.Equal(Fase.FinRonda, e.Fase);
        Assert.Equal(Equipo.A, e.Beneficiario);
        Assert.Equal(new Marcador(100, 0), e.Marcador);
        Assert.Equal("Reparto hecho: Los Tamaleros se lleva 100.", j.Staff.Aviso);
        Assert.DoesNotContain(j.Log, ev => ev is RoboIniciado);
        var cierre = Assert.IsType<RondaCerrada>(j.Log.Last(ev => ev is RondaCerrada));
        Assert.Equal((Equipo.A, 100), (cierre.Beneficiario, cierre.Puntos));
    }
}

public class RoboTests
{
    [Fact]
    public void R_ROB_01_una_sola_respuesta()
    {
        var j = Juego.EnRonda1().RoboDeB();

        j.Y(C.Robo(4));

        j.Rechazado(C.Robo(5), CodigoRechazo.EstadoInvalido);
        Assert.Equal(Fase.FinRonda, j.Estado.Fase);
    }

    [Fact]
    public void R_ROB_02_al_vencer_el_R10_el_staff_decide()
    {
        var j = Juego.EnRonda1().En(0).RoboDeB();

        j.Vence();

        Assert.Equal(10, j.T);
        Assert.True(j.Estado.AvisoPendiente);
        Assert.Equal(Fase.Robo, j.Estado.Fase);
        Assert.Equal(70, j.Estado.Banco);
        Assert.Contains("¿Acertó o Falló?", j.Staff.Aviso);
        Assert.Contains(nameof(ResponderRobo), j.Staff.ComandosPermitidos);
    }

    [Fact]
    public void R_ROB_02_en_el_robo_no_hay_mas_tiempo_ni_ya_repeti()
    {
        var j = Juego.EnRonda1().RoboDeB();
        j.Rechazado(C.MasTiempo(), CodigoRechazo.EstadoInvalido);
        j.Rechazado(C.YaRepeti(), CodigoRechazo.EstadoInvalido);

        j.Vence();

        j.Rechazado(C.MasTiempo(), CodigoRechazo.EstadoInvalido);
        j.Rechazado(C.YaRepeti(), CodigoRechazo.EstadoInvalido);
    }

    [Fact]
    public void R_ROB_03_repetida_en_el_robo_no_gasta_la_respuesta_ni_reinicia_el_R10()
    {
        var j = Juego.EnRonda1().En(0).RoboDeB();
        var reloj = j.Estado.Reloj!;

        j.En(4).Y(C.RepetidaRobo());

        Assert.Equal(Fase.Robo, j.Estado.Fase);
        Assert.Equal(70, j.Estado.Banco);
        Assert.Equal(reloj, j.Estado.Reloj);
        Assert.Empty(j.Ultima.Relojes);

        j.Y(C.Robo(2)); // una ya revelada también cuenta como Repetida (D-26)
        Assert.Equal(Fase.Robo, j.Estado.Fase);
        Assert.Equal(reloj, j.Estado.Reloj);

        j.Y(C.Robo(4));
        Assert.Equal(Fase.FinRonda, j.Estado.Fase);
    }

    [Fact]
    public void R_ROB_04_robo_acertado_suma_y_el_servidor_reparte_el_banco_al_que_roba()
    {
        var j = Juego.EnRonda1().RoboDeB();
        var reloj = j.Estado.Reloj!;

        j.Y(C.Robo(4));

        Assert.Contains(4, j.Estado.Reveladas);
        Assert.Equal(82, j.Estado.Banco);
        Assert.Null(j.Estado.Reloj);
        Assert.Contains(new OrdenReloj(reloj.TimerId, reloj.Generacion, null), j.Ultima.Relojes);
        Assert.Equal(Fase.FinRonda, j.Estado.Fase);
        Assert.Equal(Equipo.B, j.Estado.Beneficiario);
        Assert.Equal(new Marcador(0, 82), j.Estado.Marcador);
    }

    [Fact]
    public void R_ROB_04_en_la_ronda_3_el_robo_suma_por_2()
    {
        var j = Juego.EnRonda(3).RoboDeB();
        Assert.Equal(140, j.Estado.Banco);

        j.Y(C.Robo(4));

        Assert.Equal(164, j.Estado.Banco);
        Assert.Equal(164, j.Estado.Marcador.B);
    }

    [Fact]
    public void R_ROB_05_robo_fallado_el_servidor_reparte_el_banco_al_equipo_en_control()
    {
        var j = Juego.EnRonda1().RoboDeB();

        j.Y(C.Robo(null));

        Assert.Equal(70, j.Estado.Banco);
        Assert.Null(j.Estado.Reloj);
        Assert.Equal(Fase.FinRonda, j.Estado.Fase);
        Assert.Equal(Equipo.A, j.Estado.Beneficiario);
        Assert.Equal(new Marcador(70, 0), j.Estado.Marcador);
        j.Rechazado(C.RepetidaRobo(), CodigoRechazo.EstadoInvalido);
    }

    [Fact]
    public void R_ROB_05_numero_inexistente_en_el_robo_se_rechaza()
    {
        Juego.EnRonda1().RoboDeB().Rechazado(C.Robo(9), CodigoRechazo.DatosInvalidos);
    }
}

public class BancoTests
{
    [Fact]
    public void R_BAN_01_el_servidor_calcula_el_banco_por_3_en_la_ronda_4()
    {
        var j = Juego.EnRonda(4).ControlDeA();

        j.Y(C.Revelar(4));

        Assert.Equal(126, j.Estado.Banco);
    }

    [Fact]
    public void R_BAN_02_el_servidor_reparte_solo_y_conserva_el_banco_para_corregir()
    {
        var j = Juego.EnRonda1().RoboDeB().Y(C.Robo(null));

        Assert.Equal(new Marcador(70, 0), j.Estado.Marcador);
        Assert.Equal(70, j.Estado.Banco);
        Assert.Equal(Equipo.A, j.Estado.Beneficiario);
        Assert.Equal(Equipo.A, j.Staff.Beneficiario);
        Assert.DoesNotContain(j.Log, ev => ev is RepartoCorregido);
    }

    [Fact]
    public void R_BAN_02_corregir_pasa_el_mismo_banco_al_otro_equipo()
    {
        var j = Juego.EnRonda1().RoboDeB().Y(C.Robo(null));

        j.Y(C.Corregir(Equipo.B));

        Assert.Equal(new Marcador(0, 70), j.Estado.Marcador);
        Assert.Equal(Equipo.B, j.Estado.Beneficiario);
        var corregido = Assert.IsType<RepartoCorregido>(j.Log[^1]);
        Assert.Equal((Equipo.A, Equipo.B, 70), (corregido.De, corregido.A, corregido.Puntos));
        Assert.Contains(nameof(ConfirmarReparto), j.Staff.ComandosPermitidos);
    }

    [Fact]
    public void R_BAN_02_se_puede_corregir_mas_de_una_vez_en_el_fin_de_ronda()
    {
        var j = Juego.EnRonda1().RoboDeB().Y(C.Robo(null)).Y(C.Corregir(Equipo.B)).Y(C.Corregir(Equipo.A));

        Assert.Equal(new Marcador(70, 0), j.Estado.Marcador);
        Assert.Equal(Equipo.A, j.Estado.Beneficiario);
    }

    [Fact]
    public void R_BAN_02_corregir_exige_un_equipo_distinto_del_beneficiario_y_el_fin_de_ronda()
    {
        var j = Juego.EnRonda1().RoboDeB();
        j.Rechazado(C.Corregir(Equipo.B), CodigoRechazo.EstadoInvalido); // aún no se cerró la ronda

        j.Y(C.Robo(null));
        j.Rechazado(C.Corregir(), CodigoRechazo.EstadoInvalido); // sin equipo
        j.Rechazado(C.Corregir(Equipo.A), CodigoRechazo.EstadoInvalido); // ya lo tiene A
    }

    [Fact]
    public void R_BAN_02_corregir_respeta_que_el_marcador_no_baje_de_0()
    {
        var j = Juego.EnRonda1().RoboDeB().Y(C.Robo(null)).Y(C.Ajustar(Equipo.A, -40, "ajuste de prueba"));

        j.Y(C.Corregir(Equipo.B));

        Assert.Equal(new Marcador(0, 70), j.Estado.Marcador);
    }

    [Fact]
    public void R_BAN_02_no_se_corrige_despues_de_abrir_la_siguiente_ronda()
    {
        var j = Juego.EnRonda1().RoboDeB().Y(C.Robo(null)).Siguiente();

        j.Rechazado(C.Corregir(Equipo.B), CodigoRechazo.EstadoInvalido);
        Assert.DoesNotContain(nameof(ConfirmarReparto), j.Staff.ComandosPermitidos);
    }

    [Fact]
    public void R_BAN_03_al_cerrar_la_ronda_las_restantes_siguen_ocultas_hasta_que_el_staff_las_muestra()
    {
        var j = Juego.EnRonda1().RoboDeB();
        Assert.All(j.Tablero.Casillas.Where(c => c.Numero >= 4), c => Assert.Null(c.Texto));

        j.Y(C.Robo(null));

        Assert.All(j.Tablero.Casillas.Where(c => c.Numero >= 4), c => Assert.Null(c.Texto));

        j.Y(C.Restantes());

        var ocultas = j.Tablero.Casillas.Where(c => c.Numero >= 4).ToList();
        Assert.Equal(["POZOLE", "BOLO/AGUINALDO", "ROMERITOS"], ocultas.Select(c => c.Texto));
        Assert.All(ocultas, c => Assert.Equal(0, c.Puntos));
        Assert.All(ocultas, c => Assert.False(c.Revelada));
        Assert.Equal(new Marcador(70, 0), j.Estado.Marcador);
    }

    [Fact]
    public void R_BAN_04_ajuste_con_motivo_queda_en_el_log()
    {
        var j = Juego.EnRonda1().RoboDeB().Y(C.Robo(null));

        j.Y(C.Ajustar(Equipo.B, 10, "PONCHE se contó al equipo equivocado"));

        Assert.Equal(new Marcador(70, 10), j.Estado.Marcador);
        var ajuste = Assert.IsType<MarcadorAjustado>(j.Log[^1]);
        Assert.Equal(Equipo.B, ajuste.Equipo);
        Assert.Equal(10, ajuste.Puntos);
        Assert.Equal("PONCHE se contó al equipo equivocado", ajuste.Motivo);
    }

    [Fact]
    public void R_BAN_04_sin_motivo_o_con_0_puntos_son_datos_invalidos()
    {
        var j = Juego.EnRonda1().RoboDeB().Y(C.Robo(null));

        j.Rechazado(C.Ajustar(Equipo.B, 10, "  "), CodigoRechazo.DatosInvalidos);
        j.Rechazado(C.Ajustar(Equipo.B, 0, "nada"), CodigoRechazo.DatosInvalidos);
    }

    [Fact]
    public void R_BAN_04_fuera_del_fin_de_ronda_se_rechaza()
    {
        var j = Juego.EnRonda1().ControlDeA();
        j.Rechazado(C.Ajustar(Equipo.B, 10, "motivo"), CodigoRechazo.EstadoInvalido);
        j.Y(C.X()).Y(C.X()).Y(C.X());
        j.Rechazado(C.Ajustar(Equipo.B, 10, "motivo"), CodigoRechazo.EstadoInvalido);
    }

    [Fact]
    public void R_BAN_04_el_marcador_no_baja_de_0()
    {
        var j = Juego.EnRonda1().RoboDeB().Y(C.Robo(null));

        j.Y(C.Ajustar(Equipo.A, -100, "se contó de más"));

        Assert.Equal(new Marcador(0, 0), j.Estado.Marcador);
    }
}
