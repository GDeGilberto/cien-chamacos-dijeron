namespace CienChamacos.Domain.Tests;

/// <summary>Casos que encontró la revisión independiente del motor.</summary>
public class RevisionTests
{
    [Fact]
    public void R_ROB_03_repetida_con_el_aviso_del_robo_pendiente_conserva_el_aviso()
    {
        var j = Juego.EnRonda1().En(0).RoboDeB().Vence();

        j.Y(C.RepetidaRobo());

        Assert.True(j.Estado.AvisoPendiente);
        Assert.Null(j.Estado.Reloj);
        Assert.Contains("¿Acertó o Falló?", j.Staff.Aviso);

        j.Y(C.Robo(2)); // una ya revelada también es Repetida (D-26)
        Assert.True(j.Estado.AvisoPendiente);
    }

    [Fact]
    public void R_ROB_03_tras_la_repetida_al_R10_le_quedan_6_s()
    {
        var j = Juego.EnRonda1().En(0).RoboDeB();

        j.En(4).Y(C.RepetidaRobo());

        Assert.Equal(TimeSpan.FromSeconds(6), j.Estado.Reloj!.Vence - j.Ahora);
    }

    [Fact]
    public void R_GEN_04_en_modo_manual_un_ajuste_de_marcador_no_se_puede_deshacer_ni_lo_borra_deshacer()
    {
        var j = Juego.EnRonda1().Y(C.Manual(true)).ControlDeA().Y(C.Revelar(2));

        j.Y(C.Ajustar(Equipo.B, 50, "error del staff"));

        j.Rechazado(C.Deshacer(), CodigoRechazo.EstadoInvalido);
        Assert.Equal(50, j.Estado.Marcador.B);
        Assert.Contains(2, j.Estado.Reveladas);
    }

    [Fact]
    public void R_GEN_04_deshacer_en_modo_manual_no_deja_aviso_de_tiempo()
    {
        var j = Juego.EnRonda1().ControlDeA().Y(C.YaRepeti()).Y(C.Revelar(2)).Y(C.Manual(true));

        j.Y(C.Deshacer());

        Assert.False(j.Estado.AvisoPendiente);
        Assert.Null(j.Estado.Reloj);
        Assert.DoesNotContain(nameof(DarMasTiempo), j.Staff.ComandosPermitidos);
        Assert.Null(j.Staff.Aviso is { } aviso && aviso.Contains("tiempo", StringComparison.Ordinal) ? aviso : null);
    }

    [Fact]
    public void R_GEN_04_activar_el_modo_manual_quita_el_aviso_pendiente()
    {
        var j = Juego.EnRonda1().ControlDeA().Y(C.YaRepeti()).Vence();
        Assert.True(j.Estado.AvisoPendiente);

        j.Y(C.Manual(true));

        Assert.False(j.Estado.AvisoPendiente);
        Assert.DoesNotContain(nameof(DarMasTiempo), j.Staff.ComandosPermitidos);
    }

    [Fact]
    public void ADR_0010_los_comandos_de_juego_exigen_turnoId()
    {
        var j = Juego.EnRonda1().ControlDeA();
        var sinTurno = j.Motor.Decidir(j.Estado, C.X(), j.Ahora);

        Assert.Equal(CodigoRechazo.DatosInvalidos, sinTurno.Rechazo!.Codigo);
        Assert.True(j.Motor.Decidir(j.Estado, C.Pausar(), j.Ahora).Aceptado);
        Assert.True(j.Motor.Decidir(j.Estado, C.Manual(true), j.Ahora).Aceptado);
        Assert.True(j.Motor.Decidir(j.Estado, C.Terminar(), j.Ahora).Aceptado);
        Assert.Equal(CodigoRechazo.DatosInvalidos, j.Motor.Decidir(j.Estado, C.Deshacer(), j.Ahora).Rechazo!.Codigo);
    }

    [Fact]
    public void R_FIN_02_una_partida_terminada_rechaza_como_estado_invalido_antes_que_por_turno()
    {
        var j = Juego.EnRonda1().Y(C.Terminar());

        j.Rechazado(C.X() with { TurnoId = 1 }, CodigoRechazo.EstadoInvalido);
    }

    [Fact]
    public void R_PAU_01_antes_de_la_primera_ronda_no_se_pausa()
    {
        var j = Juego.Nuevo();
        j.Rechazado(C.Pausar(), CodigoRechazo.EstadoInvalido);
        j.Y(C.Empezar());
        j.Rechazado(C.Pausar(), CodigoRechazo.EstadoInvalido);

        j.Recupera();
        Assert.Empty(j.Ultima.Eventos);
    }

    [Fact]
    public void R_PAU_05_recuperar_dos_veces_no_emite_nada_la_segunda()
    {
        var j = Juego.EnRonda1().Y(C.Primero(Equipo.A)).Recupera();
        Assert.Single(j.Ultima.Eventos);

        j.Recupera();

        Assert.Empty(j.Ultima.Eventos);
        Assert.Equal(TipoPausa.Recuperada, j.Estado.Pausa!.Tipo);
    }

    [Fact]
    public void R_DSH_04_deshacer_el_cierre_de_la_ronda_vuelve_a_ocultar_las_restantes_ya_mostradas_en_el_tablero()
    {
        var j = Juego.Nuevo(preguntas: Datos.BancoCentinela()).Y(C.Empezar()).Siguiente().RoboDeB().Y(C.Robo(null)).Y(C.Restantes());
        Assert.Contains("ZZZ-P1-R6", System.Text.Json.JsonSerializer.Serialize(j.Tablero), StringComparison.Ordinal); // restantes con 0

        j.Y(C.Deshacer());

        var tablero = System.Text.Json.JsonSerializer.Serialize(j.Tablero);
        Assert.DoesNotContain("ZZZ-P1-R4", tablero, StringComparison.Ordinal);
        Assert.DoesNotContain("ZZZ-P1-R5", tablero, StringComparison.Ordinal);
        Assert.DoesNotContain("ZZZ-P1-R6", tablero, StringComparison.Ordinal);
        Assert.All(j.Tablero.Casillas.Where(c => c.Numero >= 4), c => Assert.Null(c.Texto));
        Assert.Equal(Fase.Robo, j.Estado.Fase);
    }

    [Fact]
    public void R_DSH_04_deshacer_un_acierto_del_cara_a_cara_no_filtra_la_respuesta_al_tablero()
    {
        var j = Juego.EnRonda1().Y(C.Primero(Equipo.A)).Y(C.Cara(3));

        j.Y(C.Deshacer());

        var tablero = System.Text.Json.JsonSerializer.Serialize(j.Tablero);
        Assert.DoesNotContain("BUÑUELOS", tablero, StringComparison.Ordinal);
        Assert.DoesNotContain("BU\\u00D1UELOS", tablero, StringComparison.Ordinal);
        Assert.Equal("Se deshizo la última acción", j.Tablero.Aviso);
        Assert.Equal("Se deshizo: Cara a cara: BUÑUELOS", j.Staff.Aviso);
    }
}
