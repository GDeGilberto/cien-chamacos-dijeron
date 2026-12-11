namespace CienChamacos.Domain.Tests;

public class GeneralTests
{
    [Fact]
    public void R_GEN_01_en_la_ronda_3_revelar_tamales_suma_60_al_banco()
    {
        var j = Juego.EnRonda(3).Y(C.Primero(Equipo.A)).Y(C.Cara(3)).Y(C.Cara(null));
        Assert.Equal(3, j.Estado.Ronda);
        var antes = j.Estado.Banco;

        j.Y(C.Revelar(1));

        Assert.Equal(60, j.Estado.Banco - antes);
    }

    [Fact]
    public void R_GEN_01_con_3_rondas_la_ultima_termina_la_partida_con_ganador_A()
    {
        var j = Juego.EnRonda(3, Datos.Config(multiplicadores: [1, 2, 3])).RondaRapida(Equipo.A)
            .Y(C.Ajustar(Equipo.B, 90, "ajuste de prueba"));

        j.Siguiente();

        Assert.Equal(3, j.Estado.Ronda);
        Assert.Equal(Fase.Terminada, j.Estado.Fase);
        Assert.Equal(Equipo.A, j.Estado.Ganador);
        Assert.Equal(FormaDeGanar.Puntos, j.Estado.FormaDeGanar);
    }

    [Fact]
    public void R_GEN_02_con_un_solo_staff_empezar_se_acepta()
    {
        var j = Juego.Nuevo();

        Assert.True(j.Manda(C.Empezar()).Aceptado);
    }

    [Fact]
    public void R_GEN_02_el_presentador_no_puede_revelar()
    {
        var j = Juego.EnRonda1().ControlDeA();

        j.Rechazado(C.Revelar(2) with { Rol = Rol.Presentador }, CodigoRechazo.NoPermitido);

        Assert.DoesNotContain(2, j.Estado.Reveladas);
        Assert.Equal(30, j.Estado.Banco);
    }

    [Fact]
    public void R_GEN_03_turnoId_viejo_se_rechaza_como_obsoleto()
    {
        var j = Juego.EnRonda1().ControlDeA();
        var vigente = j.Estado.TurnoId;

        j.Rechazado(C.X() with { TurnoId = vigente - 1 }, CodigoRechazo.TurnoObsoleto);
        Assert.Equal(0, j.Estado.Xs);

        j.Y(C.X() with { TurnoId = vigente });
        Assert.Equal(1, j.Estado.Xs);
    }

    [Fact]
    public void R_GEN_03_el_tablero_no_manda_comandos()
    {
        var j = Juego.EnRonda1();

        j.Rechazado(C.Primero(Equipo.A) with { Rol = Rol.Tablero }, CodigoRechazo.NoPermitido);
    }

    [Fact]
    public void R_GEN_03_el_sistema_solo_vence_relojes_y_pausa_y_el_staff_no_vence_relojes()
    {
        var j = Juego.EnRonda1().Y(C.Primero(Equipo.A));
        var reloj = j.Estado.Reloj!;

        j.Rechazado(C.X() with { Rol = Rol.Sistema }, CodigoRechazo.NoPermitido);
        j.Rechazado(C.Vencido(reloj.TimerId, reloj.Generacion) with { Rol = Rol.Staff }, CodigoRechazo.NoPermitido);
    }

    [Fact]
    public void R_GEN_03_reloj_de_generacion_vieja_se_descarta()
    {
        var j = Juego.EnRonda1().Y(C.Primero(Equipo.A));
        var viejo = j.Estado.Reloj!.Generacion;
        j.Y(C.Cara(3));
        Assert.True(j.Estado.Reloj!.Generacion > viejo);
        var antes = j.Estado;

        var d = j.Manda(C.Vencido(Motor.R5, viejo));

        Assert.True(d.Aceptado);
        Assert.Empty(d.Eventos);
        Assert.Same(antes, j.Estado);
        Assert.False(j.Estado.AvisoPendiente);
    }

    [Fact]
    public void R_GEN_04_en_modo_manual_no_se_programa_ningun_reloj()
    {
        var j = Juego.EnRonda1().Y(C.Manual(true));
        var relojes = new List<OrdenReloj>();
        j.DespuesDeAplicar = x => relojes.AddRange(x.Ultima.Relojes);

        j.ControlDeA().Y(C.X()).Y(C.Repetida()).Y(C.X()).Y(C.X());

        Assert.Equal(Fase.Robo, j.Estado.Fase);
        Assert.Null(j.Estado.Reloj);
        Assert.Empty(relojes);
        Assert.Null(j.Tablero.Comun.Reloj);
    }

    [Fact]
    public void R_GEN_04_activar_el_modo_manual_cancela_el_reloj_en_curso()
    {
        var j = Juego.EnRonda1().Y(C.Primero(Equipo.A));
        var reloj = j.Estado.Reloj!;

        j.Y(C.Manual(true));

        Assert.Null(j.Estado.Reloj);
        Assert.Contains(new OrdenReloj(reloj.TimerId, reloj.Generacion, null), j.Ultima.Relojes);
        j.Rechazado(C.Manual(true), CodigoRechazo.EstadoInvalido);
        j.Y(C.Manual(false));
        Assert.False(j.Estado.ModoManual);
    }

    [Fact]
    public void R_GEN_04_en_modo_manual_se_asigna_el_control_y_se_ajusta_el_marcador_en_cualquier_fase()
    {
        var j = Juego.EnRonda1().ControlDeA();
        j.Rechazado(C.Asignar(Equipo.B), CodigoRechazo.EstadoInvalido);
        j.Rechazado(C.Ajustar(Equipo.B, 5, "corrección"), CodigoRechazo.EstadoInvalido);

        j.Y(C.Manual(true)).Y(C.Asignar(Equipo.B)).Y(C.Ajustar(Equipo.B, 5, "corrección"));

        Assert.Equal(Equipo.B, j.Estado.EnControl);
        Assert.Equal(PasoControl.Respondiendo, j.Estado.PasoControl);
        Assert.Equal(5, j.Estado.Marcador.B);
    }

    [Fact]
    public void R_GEN_04_en_modo_manual_no_existe_el_paso_ya_repeti()
    {
        var j = Juego.EnRonda1().Y(C.Manual(true)).ControlDeA();

        Assert.Equal(PasoControl.Respondiendo, j.Estado.PasoControl);
        Assert.DoesNotContain(nameof(YaRepeti), j.Staff.ComandosPermitidos);
        Assert.Contains(nameof(MarcarRepetida), j.Staff.ComandosPermitidos);
        j.Rechazado(C.YaRepeti(), CodigoRechazo.EstadoInvalido);

        j.Y(C.Repetida()).Y(C.Revelar(2)); // Repetida y Revelar funcionan de inmediato
        Assert.Equal(PasoControl.Respondiendo, j.Estado.PasoControl); // el turno siguiente tampoco espera
        Assert.Contains(2, j.Estado.Reveladas);
    }

    [Fact]
    public void R_GEN_04_activar_el_modo_manual_con_el_turno_esperando_ya_repeti_pasa_a_respondiendo()
    {
        var j = Juego.EnRonda1().ControlDeA();
        Assert.Equal(PasoControl.EsperaYaRepeti, j.Estado.PasoControl);

        j.Y(C.Manual(true));

        Assert.Equal(PasoControl.Respondiendo, j.Estado.PasoControl);
        Assert.DoesNotContain(nameof(YaRepeti), j.Staff.ComandosPermitidos);
    }

    [Fact]
    public void R_GEN_04_deshacer_en_modo_manual_vuelve_a_respondiendo()
    {
        var j = Juego.EnRonda1().ControlDeA().Y(C.YaRepeti()).Y(C.Revelar(2)).Y(C.Manual(true));

        j.Y(C.Deshacer());

        Assert.Equal(PasoControl.Respondiendo, j.Estado.PasoControl);
        Assert.DoesNotContain(nameof(YaRepeti), j.Staff.ComandosPermitidos);
    }
}

public class PreparacionTests
{
    [Fact]
    public void R_PRE_03_con_6_preguntas_no_se_puede_empezar()
    {
        var j = Juego.Nuevo(preguntas: Datos.Banco(6));

        j.Rechazado(C.Empezar(), CodigoRechazo.PreguntasInsuficientes);

        Assert.Equal(Fase.Preparando, j.Estado.Fase);
        Assert.False(j.Estado.Empezada);
    }

    [Fact]
    public void R_PRE_03_con_7_preguntas_tampoco_porque_se_apartan_2_de_desempate()
    {
        // D-14 y D-20: 4 rondas + 2 de reemplazo + 2 de desempate = 8.
        Juego.Nuevo(preguntas: Datos.Banco(7)).Rechazado(C.Empezar(), CodigoRechazo.PreguntasInsuficientes);
    }

    [Fact]
    public void R_PRE_03_con_9_preguntas_se_apartan_8_y_P9_queda_libre()
    {
        var j = Juego.Nuevo(preguntas: Datos.Banco(9));

        j.Y(C.Empezar());

        var e = j.Estado;
        Assert.Equal(["P1", "P2", "P3", "P4"], e.PreguntasDeRonda);
        Assert.Equal(["P5", "P6"], e.Reemplazos);
        Assert.Equal(["P7", "P8"], e.Desempates);
        Assert.Equal(8, e.Reservadas.Count);
        Assert.Equal(["P9"], Motor.PreguntasLibres(e).Select(p => p.Id));
        Assert.Equal(Fase.Preparando, e.Fase);
        Assert.True(e.Empezada);
        Assert.Equal(0, e.Ronda);
        Assert.Equal(Marcador.Cero, e.Marcador);
        Assert.Equal(0, j.Tablero.Comun.Ronda!.Numero);
    }

    [Fact]
    public void R_PRE_03_no_se_empieza_dos_veces()
    {
        var j = Juego.Nuevo().Y(C.Empezar());

        j.Rechazado(C.Empezar(), CodigoRechazo.EstadoInvalido);
    }

    [Fact]
    public void R_PRE_03_siguiente_ronda_antes_de_empezar_se_rechaza()
    {
        Juego.Nuevo().Rechazado(C.Siguiente(), CodigoRechazo.EstadoInvalido);
    }
}

public class PreguntasTests
{
    [Fact]
    public void R_PRG_01_se_numeran_1_a_N_de_mas_a_menos_puntos()
    {
        var (p, error) = ReglasDePregunta.Crear("P1", "Navidad", "Posada",
            [("ROMERITOS", 8), ("TAMALES", 30), ("POZOLE", 12), ("PONCHE", 24), ("BUÑUELOS", 16), ("BOLO/AGUINALDO", 10)]);

        Assert.Null(error);
        Assert.Equal(1, p!.Respuestas.Single(r => r.Texto == "TAMALES").Numero);
        Assert.Equal(6, p.Respuestas.Single(r => r.Texto == "ROMERITOS").Numero);
    }

    [Theory]
    [InlineData(2)]
    [InlineData(9)]
    public void R_PRG_01_menos_de_3_o_mas_de_8_respuestas_se_rechazan(int cuantas)
    {
        var respuestas = Enumerable.Range(1, cuantas).Select(i => ($"R{i}", 100 - i)).ToList();

        var (p, error) = ReglasDePregunta.Crear("PX", "c", "t", respuestas);

        Assert.Null(p);
        Assert.Contains("PX", error);
    }

    [Fact]
    public void R_PRG_01_puntos_repetidos_o_respuestas_vacias_se_rechazan()
    {
        Assert.NotNull(ReglasDePregunta.Crear("PX", "c", "t", [("A", 10), ("B", 10), ("C", 5)]).Error);
        Assert.NotNull(ReglasDePregunta.Crear("PX", "c", "t", [("A", 10), (" ", 9), ("C", 5)]).Error);
        Assert.NotNull(ReglasDePregunta.Validar(new Pregunta("PX", "c", "t",
            [new(2, "A", 10), new(1, "B", 9), new(3, "C", 5)])));
    }

    [Fact]
    public void R_PRG_01_las_preguntas_invalidas_no_cuentan_para_empezar()
    {
        var invalida = new Pregunta("MALA", "c", "t", [new(1, "A", 10), new(2, "B", 5)]);
        var preguntas = Datos.Banco(7).Append(invalida).ToList();

        Juego.Nuevo(preguntas: preguntas).Rechazado(C.Empezar(), CodigoRechazo.PreguntasInsuficientes);
    }

    [Fact]
    public void R_PRG_02_por_defecto_la_muerte_subita_no_gasta_la_pregunta_de_reemplazo()
    {
        var j = Juego.EnRonda1();

        j.MuerteSubita();

        Assert.Equal("P1", j.Estado.Pregunta!.Id);
        Assert.Equal(["P1"], j.Estado.Usadas);
        Assert.Equal(["P5", "P6"], j.Estado.Reemplazos);
    }

    [Fact]
    public void R_CAC_14_con_ciclos_configurados_la_muerte_subita_cambia_la_pregunta_por_un_reemplazo()
    {
        var j = Juego.EnRonda1(Datos.Config() with { CiclosMuerteSubita = 2 }).MuerteSubita();

        j.Y(C.Cara(null)).Y(C.Cara(null)); // ciclo 1 de muerte súbita (B y A)
        Assert.Equal("P1", j.Estado.Pregunta!.Id);
        Assert.Equal(PasoCara.MuerteSubita, j.Estado.CaraACara!.Paso);

        j.Y(C.Cara(null)).Y(C.Cara(null)); // ciclo 2: toca cambiar

        var e = j.Estado;
        Assert.Equal("P5", e.Pregunta!.Id);
        Assert.Equal(PasoCara.EsperandoBoton, e.CaraACara!.Paso);
        Assert.Equal(1, e.CaraACara.Ciclo);
        Assert.Equal(["P6"], e.Reemplazos);
        Assert.Equal(0, e.Banco);
        Assert.Null(e.Reloj);
        Assert.Equal("Ana", Motor.JugadorDeCara(e, Equipo.A)); // se jugó un ciclo completo: la fila avanza (D-27)
    }

    [Fact]
    public void R_CAC_14_sin_configurar_nunca_se_cambia_la_pregunta()
    {
        var j = Juego.EnRonda1().MuerteSubita();

        j.CiclosFallidos(2); // menos de 3 ciclos: no pasa nada, la pregunta sigue

        Assert.Equal("P1", j.Estado.Pregunta!.Id);
        Assert.Equal(PasoCara.MuerteSubita, j.Estado.CaraACara!.Paso);
        Assert.False(j.Estado.CaraACara.CambioPendiente);
    }

    [Fact]
    public void R_CAC_15_tras_3_ciclos_sin_acierto_el_staff_decide_y_la_muerte_subita_espera_sin_reloj()
    {
        var j = Juego.EnRonda1().MuerteSubita().CiclosFallidos(3);

        Assert.True(j.Estado.CaraACara!.CambioPendiente);
        Assert.True(j.Staff.CambioPreguntaPendiente);
        Assert.Null(j.Estado.Reloj);
        Assert.Contains("cambiamos de pregunta", j.Staff.Aviso);
        Assert.Contains(nameof(CambiarPreguntaMuerteSubita), j.Staff.ComandosPermitidos);
        Assert.Contains(nameof(SeguirMuerteSubita), j.Staff.ComandosPermitidos);
        j.Rechazado(C.Cara(1), CodigoRechazo.EstadoInvalido);
    }

    [Fact]
    public void R_CAC_15_cambiar_usa_un_reemplazo_y_abre_una_pregunta_nueva_con_botones()
    {
        var j = Juego.EnRonda1().MuerteSubita().CiclosFallidos(3).Y(C.CambiarPregunta());

        var e = j.Estado;
        Assert.Equal("P5", e.Pregunta!.Id);
        Assert.Equal(PasoCara.EsperandoBoton, e.CaraACara!.Paso);
        Assert.False(e.CaraACara.CambioPendiente);
        Assert.Equal(["P6"], e.Reemplazos);
        Assert.False(j.Staff.CambioPreguntaPendiente);
        Assert.DoesNotContain(nameof(CambiarPreguntaMuerteSubita), j.Staff.ComandosPermitidos);
    }

    [Fact]
    public void R_CAC_15_seguir_conserva_la_pregunta_reinicia_el_reloj_y_vuelve_a_preguntar_3_ciclos_despues()
    {
        var j = Juego.EnRonda1().MuerteSubita().CiclosFallidos(3).Y(C.Seguir());

        Assert.Equal("P1", j.Estado.Pregunta!.Id);
        Assert.False(j.Estado.CaraACara!.CambioPendiente);
        Assert.NotNull(j.Estado.Reloj);

        j.CiclosFallidos(2);
        Assert.False(j.Estado.CaraACara.CambioPendiente);

        j.CiclosFallidos(1);
        Assert.True(j.Estado.CaraACara.CambioPendiente);
        j.Y(C.CambiarPregunta());
        Assert.Equal("P5", j.Estado.Pregunta!.Id);
    }

    [Fact]
    public void R_CAC_15_los_comandos_se_rechazan_si_no_hay_aviso()
    {
        var j = Juego.EnRonda1().MuerteSubita();

        j.Rechazado(C.CambiarPregunta(), CodigoRechazo.EstadoInvalido);
        j.Rechazado(C.Seguir(), CodigoRechazo.EstadoInvalido);
    }

    [Fact]
    public void R_CAC_15_deshacer_la_respuesta_que_disparo_el_aviso_lo_quita()
    {
        var j = Juego.EnRonda1().MuerteSubita().CiclosFallidos(3).Y(C.Deshacer());

        Assert.False(j.Estado.CaraACara!.CambioPendiente);
        Assert.Equal(PasoCara.MuerteSubita, j.Estado.CaraACara.Paso);
    }

    [Fact]
    public void R_CAC_15_sin_reemplazos_no_se_pregunta_y_la_muerte_subita_sigue()
    {
        var j = Juego.EnRonda1();
        for (var r = 0; r < 2; r++)
        {
            j.MuerteSubita().CiclosFallidos(3).Y(C.CambiarPregunta()); // gasta un reemplazo
            j.ControlDeA().Y(C.X()).Y(C.X()).Y(C.X()).Y(C.Robo(null)).Siguiente();
        }

        j.MuerteSubita().CiclosFallidos(3);

        Assert.Empty(j.Estado.Reemplazos);
        Assert.False(j.Estado.CaraACara!.CambioPendiente);
        Assert.NotNull(j.Estado.Reloj);
    }

    [Fact]
    public void R_CAC_15_con_ciclos_configurados_no_hay_aviso_porque_cambia_solo()
    {
        var j = Juego.EnRonda1(Datos.Config() with { CiclosMuerteSubita = 5 }).MuerteSubita().CiclosFallidos(3);

        Assert.False(j.Estado.CaraACara!.CambioPendiente);
        Assert.Equal("P1", j.Estado.Pregunta!.Id);
    }

    [Fact]
    public void R_CAC_14_sin_reemplazos_la_muerte_subita_pasa_a_preguntas_agotadas()
    {
        var j = Juego.EnRonda1(Datos.Config() with { CiclosMuerteSubita = 1 });
        // Ronda 1 y 2 gastan los dos reemplazos; la 3.ª ya no tiene.
        for (var r = 0; r < 2; r++)
        {
            j.MuerteSubita().Y(C.Cara(null)).Y(C.Cara(null)); // cambia a un reemplazo
            j.ControlDeA().Y(C.X()).Y(C.X()).Y(C.X()).Y(C.Robo(null)).Siguiente();
        }

        j.MuerteSubita().Y(C.Cara(null)).Y(C.Cara(null));

        Assert.Equal(Fase.PreguntasAgotadas, j.Estado.Fase);
        Assert.Null(j.Estado.Reloj);
    }

    [Fact]
    public void R_PRG_03_elegir_pregunta_fuera_de_preguntas_agotadas_se_rechaza()
    {
        Juego.EnRonda1().Rechazado(C.Elegir("P9"), CodigoRechazo.EstadoInvalido);
    }

    [Fact]
    public void R_PRG_03_una_partida_nueva_empieza_sin_preguntas_usadas()
    {
        var j = Juego.EnRonda1().Y(C.Terminar());
        Assert.NotEmpty(j.Estado.Usadas);

        var nueva = Juego.Nuevo();

        Assert.Empty(nueva.Estado.Usadas);
        Assert.Equal(10, Motor.PreguntasLibres(nueva.Estado).Count);
    }
}
