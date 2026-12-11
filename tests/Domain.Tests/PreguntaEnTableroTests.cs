namespace CienChamacos.Domain.Tests;

/// <summary>D-45: el ojo de la pregunta muestra u oculta la pregunta en el tablero durante el cara a cara y el desempate.</summary>
public class PreguntaEnTableroTests
{
    [Fact]
    public void D_45_en_el_cara_a_cara_la_pregunta_nace_oculta_en_el_tablero_pero_el_staff_la_ve()
    {
        var j = Juego.EnRonda1();

        Assert.Null(j.Tablero.Pregunta);
        Assert.NotNull(j.Staff.Pregunta);
        Assert.False(j.Staff.PreguntaEnTablero);
        Assert.Contains(nameof(AlternarPreguntaEnTablero), j.Staff.ComandosPermitidos);
    }

    [Fact]
    public void D_50_al_presionar_el_boton_el_tablero_muestra_la_pregunta_y_el_ojo_aun_puede_ocultarla()
    {
        var j = Juego.EnRonda1().Y(C.Primero(Equipo.A));

        Assert.Equal("Nombra algo que se come en una posada mexicana", j.Tablero.Pregunta!.Texto);
        Assert.True(j.Staff.PreguntaEnTablero);

        j.Y(C.Ojo());
        Assert.Null(j.Tablero.Pregunta);
        Assert.False(j.Staff.PreguntaEnTablero);
    }

    [Fact]
    public void D_45_el_ojo_muestra_y_oculta_la_pregunta_en_el_tablero_y_queda_en_el_log()
    {
        var j = Juego.EnRonda1();
        var turno = j.Estado.TurnoId;

        j.Y(C.Ojo());
        Assert.Equal("Nombra algo que se come en una posada mexicana", j.Tablero.Pregunta!.Texto);
        Assert.True(j.Staff.PreguntaEnTablero);
        Assert.Equal(turno, j.Estado.TurnoId); // no cambia el turno

        j.Y(C.Ojo());
        Assert.Null(j.Tablero.Pregunta);
        Assert.False(j.Staff.PreguntaEnTablero);

        Assert.Equal([true, false], j.Log.OfType<PreguntaEnTableroCambiada>().Select(e => e.Visible));
    }

    [Fact]
    public void D_45_el_estado_sale_del_log_sin_depender_de_nada_mas()
    {
        var j = Juego.EnRonda1().Y(C.Primero(Equipo.A));

        var reconstruido = j.Log.Aggregate(j.Inicial, j.Motor.Aplicar);

        Assert.True(reconstruido.PreguntaEnTablero);
        Assert.Equal(j.Estado.PreguntaEnTablero, reconstruido.PreguntaEnTablero);
    }

    [Fact]
    public void D_45_en_las_rondas_el_tablero_sigue_viendo_la_pregunta_sin_el_ojo()
    {
        var j = Juego.EnRonda1().ControlDeA();
        Assert.NotNull(j.Tablero.Pregunta);
        Assert.DoesNotContain(nameof(AlternarPreguntaEnTablero), j.Staff.ComandosPermitidos);

        j.Y(C.X()).Y(C.X()).Y(C.X());
        Assert.Equal(Fase.Robo, j.Estado.Fase);
        Assert.NotNull(j.Tablero.Pregunta);

        j.Y(C.Robo(null));
        Assert.Equal(Fase.FinRonda, j.Estado.Fase);
        Assert.NotNull(j.Tablero.Pregunta);
    }

    [Fact]
    public void D_45_el_ojo_se_rechaza_fuera_del_cara_a_cara_y_del_desempate()
    {
        var j = Juego.Nuevo();
        j.Rechazado(C.Ojo(), CodigoRechazo.EstadoInvalido); // Preparando

        j.Y(C.Empezar());
        j.Rechazado(C.Ojo(), CodigoRechazo.EstadoInvalido); // Reglas, aún sin pregunta

        j.Siguiente().ControlDeA();
        j.Rechazado(C.Ojo(), CodigoRechazo.EstadoInvalido); // Control
    }

    [Fact]
    public void D_45_el_ojo_solo_lo_manda_el_staff_y_pide_turno_vigente()
    {
        var j = Juego.EnRonda1();

        j.Rechazado(C.Ojo() with { Rol = Rol.Presentador }, CodigoRechazo.NoPermitido);
        j.Rechazado(C.Ojo() with { Rol = Rol.Tablero }, CodigoRechazo.NoPermitido);
        j.Rechazado(C.Ojo() with { TurnoId = j.Estado.TurnoId - 1 }, CodigoRechazo.TurnoObsoleto);
    }

    [Fact]
    public void D_45_cada_pregunta_nueva_vuelve_a_ocultarse_en_el_desempate()
    {
        var j = Juego.EmpateEn200().Siguiente().Y(C.Ojo());
        Assert.NotNull(j.Tablero.Pregunta);

        j.LlegaAlTope(); // entra la 2.ª pregunta de desempate
        Assert.Equal("P8", j.Estado.Pregunta!.Id);
        Assert.Null(j.Tablero.Pregunta);
        Assert.False(j.Staff.PreguntaEnTablero);
    }

    [Fact]
    public void D_45_en_el_desempate_nace_oculta_y_el_ojo_funciona()
    {
        var j = Juego.EmpateEn200().Siguiente();
        Assert.Equal(Fase.Desempate, j.Estado.Fase);
        Assert.Null(j.Tablero.Pregunta);

        j.Y(C.Ojo());
        Assert.NotNull(j.Tablero.Pregunta);

        j.LlegaAlTope(); // segunda pregunta de desempate
        Assert.Null(j.Tablero.Pregunta);
    }

    [Fact]
    public void D_45_el_ojo_no_se_deshace_ni_borra_el_deshacer()
    {
        var j = Juego.EnRonda1().Y(C.Primero(Equipo.A)).Y(C.Ojo()).Y(C.Ojo());
        Assert.True(j.Staff.PuedeDeshacer);

        j.Y(C.Cara(2)).Y(C.Deshacer());

        Assert.True(j.Estado.PreguntaEnTablero);
        Assert.NotNull(j.Tablero.Pregunta);
    }

    [Fact]
    public void D_45_el_tablero_con_la_pregunta_visible_sigue_sin_filtrar_respuestas()
    {
        var j = Juego.Nuevo(preguntas: Datos.BancoCentinela()).Y(C.Empezar()).Siguiente().Y(C.Ojo());

        var json = System.Text.Json.JsonSerializer.Serialize(j.Tablero);

        Assert.Contains("QQQ-PREGUNTA-1", json);
        Assert.DoesNotContain("ZZZ-", json);
    }

    [Fact]
    public void D_44_una_partida_con_modo_manual_inicial_nace_sin_relojes()
    {
        var j = Juego.Nuevo(Datos.Config(modoManualInicial: true)).Y(C.Empezar()).Siguiente();
        Assert.True(j.Estado.ModoManual);
        Assert.True(j.Tablero.Comun.ModoManual);

        j.Y(C.Primero(Equipo.A));

        Assert.Null(j.Estado.Reloj);
        Assert.Empty(j.Ultima.Relojes);
        Assert.DoesNotContain(nameof(YaRepeti), j.Staff.ComandosPermitidos);

        j.Y(C.Cara(1));
        Assert.Equal(PasoControl.Respondiendo, j.Estado.PasoControl);
    }

    [Fact]
    public void D_44_el_modo_manual_inicial_se_puede_quitar_para_usar_relojes()
    {
        var j = Juego.EnRonda1(Datos.Config(modoManualInicial: true)).Y(C.Manual(false));

        j.Y(C.Primero(Equipo.A));

        Assert.NotNull(j.Estado.Reloj);
    }

    [Fact]
    public void D_44_sin_la_opcion_la_partida_sigue_con_relojes()
    {
        var j = Juego.EnRonda1().Y(C.Primero(Equipo.A));

        Assert.False(j.Estado.ModoManual);
        Assert.NotNull(j.Estado.Reloj);
    }
}
