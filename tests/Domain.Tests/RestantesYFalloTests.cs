using System.Text.Json;

namespace CienChamacos.Domain.Tests;

/// <summary>D-38: lo que faltó lo muestra el staff en el fin de ronda. D-39: señal de la X para el tablero.</summary>
public class RestantesYFalloTests
{
    /// <summary>Robo de B con TAMALES, PONCHE y BUÑUELOS revelados; falla y la ronda 1 queda en FinRonda con 4, 5 y 6 por mostrar.</summary>
    private static Juego FinConFaltantes() => Juego.EnRonda1().RoboDeB().Y(C.Robo(null));

    /// <summary>Ronda 1 con las 6 reveladas: no falta ninguna.</summary>
    private static Juego FinSinFaltantes()
    {
        var j = Juego.EnRonda1().ControlDeA();
        foreach (var n in new[] { 2, 3, 4, 5, 6 })
        {
            j.Y(C.Revelar(n));
        }

        return j;
    }

    private static EstadoPartida Reconstruir(Juego j) =>
        j.Log
            .Select(e => (EventoJuego)JsonSerializer.Deserialize(JsonSerializer.Serialize(e, e.GetType()), e.GetType())!)
            .Aggregate(j.Inicial, j.Motor.Aplicar);

    // ---------- R-BAN-03 / D-38 ----------

    [Fact]
    public void R_BAN_03_el_fin_de_ronda_deja_las_restantes_por_mostrar_y_bloquea_la_siguiente_ronda()
    {
        var j = FinConFaltantes();

        Assert.Equal(Fase.FinRonda, j.Estado.Fase);
        Assert.Equal([4, 5, 6], j.Staff.RestantesPorMostrar);
        Assert.Contains(nameof(RevelarRestante), j.Staff.ComandosPermitidos);
        Assert.Contains(nameof(RevelarRestantes), j.Staff.ComandosPermitidos);
        Assert.DoesNotContain(nameof(SiguienteRonda), j.Staff.ComandosPermitidos);
        j.Rechazado(C.Siguiente(), CodigoRechazo.EstadoInvalido);
    }

    [Fact]
    public void R_BAN_03_mostrar_una_restante_la_pone_en_el_tablero_con_0_y_no_cambia_banco_ni_marcador()
    {
        var j = FinConFaltantes();
        var marcador = j.Estado.Marcador;
        var turno = j.Estado.TurnoId;

        j.Y(C.Restante(5));

        var casilla = j.Tablero.Casillas.Single(c => c.Numero == 5);
        Assert.Equal("BOLO/AGUINALDO", casilla.Texto);
        Assert.Equal(0, casilla.Puntos);
        Assert.False(casilla.Revelada);
        Assert.All(j.Tablero.Casillas.Where(c => c.Numero is 4 or 6), c => Assert.Null(c.Texto));
        Assert.Equal(marcador, j.Estado.Marcador);
        Assert.Equal(70, j.Estado.Banco);
        Assert.Equal(turno, j.Estado.TurnoId);
        Assert.Equal([4, 6], j.Staff.RestantesPorMostrar);
        Assert.IsType<RestanteRevelada>(j.Log[^1]);
    }

    [Fact]
    public void R_BAN_03_con_todas_mostradas_se_habilita_la_siguiente_ronda()
    {
        var j = FinConFaltantes().Y(C.Restante(4)).Y(C.Restante(5));
        j.Rechazado(C.Siguiente(), CodigoRechazo.EstadoInvalido);

        j.Y(C.Restante(6));

        Assert.Empty(j.Staff.RestantesPorMostrar);
        Assert.Contains(nameof(SiguienteRonda), j.Staff.ComandosPermitidos);
        Assert.DoesNotContain(nameof(RevelarRestante), j.Staff.ComandosPermitidos);
        j.Y(C.Siguiente());
        Assert.Equal(2, j.Estado.Ronda);
    }

    [Fact]
    public void R_BAN_03_mostrar_todas_las_restantes_de_una_vez_emite_un_evento_por_casilla()
    {
        var j = FinConFaltantes().Y(C.Restante(4));

        j.Y(C.Restantes());

        Assert.Equal([5, 6], j.Ultima.Eventos.OfType<RestanteRevelada>().Select(e => e.Numero));
        Assert.Empty(j.Staff.RestantesPorMostrar);
        Assert.Equal(["POZOLE", "BOLO/AGUINALDO", "ROMERITOS"], j.Tablero.Casillas.Where(c => c.Numero >= 4).Select(c => c.Texto));
        Assert.Equal(new Marcador(70, 0), j.Estado.Marcador);
    }

    [Fact]
    public void R_BAN_03_restante_ya_mostrada_revelada_o_inexistente_son_datos_invalidos()
    {
        var j = FinConFaltantes().Y(C.Restante(4));

        j.Rechazado(C.Restante(4), CodigoRechazo.DatosInvalidos); // ya mostrada
        j.Rechazado(C.Restante(1), CodigoRechazo.DatosInvalidos); // salió en la ronda
        j.Rechazado(C.Restante(9), CodigoRechazo.DatosInvalidos); // no existe
    }

    [Fact]
    public void R_BAN_03_si_no_falto_ninguna_no_hay_nada_que_mostrar_y_la_siguiente_ronda_esta_habilitada()
    {
        var j = FinSinFaltantes();

        Assert.Equal(Fase.FinRonda, j.Estado.Fase);
        Assert.Empty(j.Staff.RestantesPorMostrar);
        Assert.Contains(nameof(SiguienteRonda), j.Staff.ComandosPermitidos);
        Assert.DoesNotContain(nameof(RevelarRestante), j.Staff.ComandosPermitidos);
        Assert.DoesNotContain(nameof(RevelarRestantes), j.Staff.ComandosPermitidos);
        j.Rechazado(C.Restantes(), CodigoRechazo.EstadoInvalido);
        j.Rechazado(C.Restante(1), CodigoRechazo.DatosInvalidos);
        j.Y(C.Siguiente());
        Assert.Equal(2, j.Estado.Ronda);
    }

    [Fact]
    public void R_BAN_03_fuera_del_fin_de_ronda_se_rechaza()
    {
        var control = Juego.EnRonda1().ControlDeA();
        control.Rechazado(C.Restante(4), CodigoRechazo.EstadoInvalido);
        control.Rechazado(C.Restantes(), CodigoRechazo.EstadoInvalido);

        var robo = Juego.EnRonda1().RoboDeB();
        robo.Rechazado(C.Restante(4), CodigoRechazo.EstadoInvalido);
        robo.Rechazado(C.Restantes(), CodigoRechazo.EstadoInvalido);

        Juego.EnRonda1().Rechazado(C.Restante(4), CodigoRechazo.EstadoInvalido);
    }

    [Fact]
    public void R_BAN_03_valida_rol_turno_y_pausa()
    {
        var j = FinConFaltantes();

        j.Rechazado(C.Restante(4) with { Rol = Rol.Tablero }, CodigoRechazo.NoPermitido);
        j.Rechazado(C.Restantes() with { Rol = Rol.Presentador }, CodigoRechazo.NoPermitido);
        j.Rechazado(C.Restante(4) with { TurnoId = j.Estado.TurnoId - 1 }, CodigoRechazo.TurnoObsoleto);
        j.Rechazado(C.Restantes() with { TurnoId = j.Estado.TurnoId + 1 }, CodigoRechazo.TurnoObsoleto);

        j.Y(C.Pausar());
        j.Rechazado(C.Restante(4), CodigoRechazo.EstadoInvalido);
        j.Y(C.Reanudar()).Y(C.Restante(4));
    }

    [Fact]
    public void R_BAN_03_funciona_en_modo_manual()
    {
        var j = Juego.EnRonda1().Y(C.Manual(true)).RoboDeB().Y(C.Robo(null));

        j.Y(C.Restante(6)).Y(C.Restantes()).Y(C.Siguiente());

        Assert.Equal(2, j.Estado.Ronda);
    }

    [Fact]
    public void R_BAN_03_se_puede_corregir_y_ajustar_con_restantes_pendientes()
    {
        var j = FinConFaltantes();

        j.Y(C.Corregir(Equipo.B)).Y(C.Ajustar(Equipo.A, 5, "prueba"));

        Assert.Equal([4, 5, 6], j.Staff.RestantesPorMostrar);
        Assert.Equal(new Marcador(5, 70), j.Estado.Marcador);
    }

    [Fact]
    public void R_BAN_03_en_la_ultima_ronda_tambien_hay_que_mostrar_antes_de_cerrar_el_juego()
    {
        var j = Juego.EnRonda(4).Y(C.Primero(Equipo.A)).Y(C.Cara(1)).Y(C.X()).Y(C.X()).Y(C.X()).Y(C.Robo(null));

        Assert.Equal(Fase.FinRonda, j.Estado.Fase);
        j.Rechazado(C.Siguiente(), CodigoRechazo.EstadoInvalido);
        j.Y(C.Restantes()).Y(C.Siguiente());

        Assert.Equal(Fase.Terminada, j.Estado.Fase);
    }

    [Fact]
    public void R_FIN_02_terminar_la_partida_no_exige_mostrar_las_restantes()
    {
        var j = FinConFaltantes();

        j.Y(C.Terminar());

        Assert.Equal(Fase.Abandonada, j.Estado.Fase);
    }

    [Fact]
    public void R_DSH_01_mostrar_restantes_no_borra_el_deshacer_y_al_deshacer_vuelven_a_ocultarse()
    {
        var j = FinConFaltantes().Y(C.Restante(4));
        Assert.True(j.Staff.PuedeDeshacer);

        j.Y(C.Deshacer());

        Assert.Equal(Fase.Robo, j.Estado.Fase);
        Assert.Empty(j.Estado.RestantesMostradas);
        Assert.All(j.Tablero.Casillas.Where(c => c.Numero >= 4), c => Assert.Null(c.Texto));
    }

    [Fact]
    public void ADR_0003_las_restantes_mostradas_se_recuperan_desde_el_log()
    {
        var j = FinConFaltantes().Y(C.Restante(6)).Y(C.Restantes()).Y(C.Siguiente());
        j.Y(C.Primero(Equipo.B)).Y(C.Cara(2));
        Assert.Equal(JsonSerializer.Serialize(j.Estado), JsonSerializer.Serialize(Reconstruir(j)));

        var antes = FinConFaltantes().Y(C.Restante(5));
        var reconstruido = Reconstruir(antes);
        Assert.Equal([5], reconstruido.RestantesMostradas);
        Assert.Equal([4, 6], Motor.Pendientes(reconstruido));
    }

    // ---------- D-39: señal de la X ----------

    [Fact]
    public void D_39_la_X_de_turno_deja_el_fallo_con_id_y_equipo()
    {
        var j = Juego.EnRonda1().ControlDeA();
        Assert.Null(j.Tablero.Fallo);

        j.Y(C.X());

        Assert.Equal(new FalloVista(1, TipoFallo.Turno, Equipo.A), j.Tablero.Fallo);
        j.Y(C.X());
        Assert.Equal(new FalloVista(2, TipoFallo.Turno, Equipo.A), j.Tablero.Fallo);
    }

    [Fact]
    public void D_39_no_esta_en_el_cara_a_cara_deja_el_fallo_de_ese_equipo()
    {
        var j = Juego.EnRonda1().Y(C.Primero(Equipo.A)).Y(C.Cara(null));

        Assert.Equal(new FalloVista(1, TipoFallo.CaraACara, Equipo.A), j.Tablero.Fallo);

        j.Y(C.Cara(null));

        Assert.Equal(new FalloVista(2, TipoFallo.CaraACara, Equipo.B), j.Tablero.Fallo);
    }

    [Fact]
    public void D_39_un_acierto_o_una_repetida_no_dejan_fallo()
    {
        var j = Juego.EnRonda1().Y(C.Primero(Equipo.A)).Y(C.Cara(3));
        Assert.Null(j.Tablero.Fallo);

        j.Y(C.RepetidaCara());
        Assert.Null(j.Tablero.Fallo);

        j.Y(C.Cara(2));
        Assert.Null(j.Tablero.Fallo);
    }

    [Fact]
    public void D_39_el_robo_fallado_deja_el_fallo_del_equipo_que_robaba_aunque_la_fase_ya_sea_FinRonda()
    {
        var j = Juego.EnRonda1().RoboDeB();
        var ultimoDeTurno = j.Tablero.Fallo;
        Assert.Equal(TipoFallo.Turno, ultimoDeTurno!.Tipo);

        j.Y(C.Robo(null));

        Assert.Equal(Fase.FinRonda, j.Estado.Fase);
        Assert.Equal(new FalloVista(ultimoDeTurno.Id + 1, TipoFallo.Robo, Equipo.B), j.Tablero.Fallo);
    }

    [Fact]
    public void D_39_el_robo_acertado_no_deja_fallo_nuevo()
    {
        var j = Juego.EnRonda1().RoboDeB();
        var antes = j.Tablero.Fallo;

        j.Y(C.Robo(4));

        Assert.Equal(antes, j.Tablero.Fallo);
    }

    [Fact]
    public void D_39_deshacer_no_repite_ids_y_la_siguiente_X_trae_otro()
    {
        var j = Juego.EnRonda1().ControlDeA().Y(C.X());
        var primero = j.Tablero.Fallo!.Id;

        j.Y(C.Deshacer());
        Assert.Equal(primero, j.Tablero.Fallo!.Id);

        j.Y(C.X());

        Assert.True(j.Tablero.Fallo!.Id > primero);
    }

    [Fact]
    public void D_39_una_ronda_nueva_limpia_el_fallo_pero_el_contador_sigue()
    {
        var j = Juego.EnRonda1().RoboDeB().Y(C.Robo(null)).Siguiente();
        Assert.Null(j.Tablero.Fallo);

        j.Y(C.Primero(Equipo.A)).Y(C.Cara(null));

        Assert.Equal(5, j.Tablero.Fallo!.Id); // 3 X de turno + robo + este No está
    }

    [Fact]
    public void D_39_el_fallo_se_recupera_desde_el_log_igual()
    {
        var j = Juego.EnRonda1().RoboDeB().Y(C.Robo(null));

        var reconstruido = Reconstruir(j);

        Assert.Equal(j.Estado.UltimoFallo, reconstruido.UltimoFallo);
        Assert.Equal(j.Estado.Fallos, reconstruido.Fallos);
        Assert.Equal(JsonSerializer.Serialize(j.Tablero), JsonSerializer.Serialize(new Proyector().Tablero(reconstruido, j.Ahora)));
    }
}
