using System.Text.Json;

namespace CienChamacos.Domain.Tests;

/// <summary>Campos de las vistas que necesitan las pantallas: ciclo, modo manual, pregunta de desempate, hora e intentos.</summary>
public class VistasNuevasTests
{
    [Fact]
    public void El_ciclo_del_cara_a_cara_es_1_en_la_ronda_y_null_fuera_de_el()
    {
        var j = Juego.EnRonda1();
        Assert.Equal(1, j.Tablero.Comun.Ciclo);

        j.MuerteSubita(); // en la ronda ya no hay ciclos: sigue en 1 (D-46)
        Assert.Equal(1, j.Staff.Comun.Ciclo);

        j.Y(C.Cara(1));
        Assert.Null(j.Presentador.Comun.Ciclo);
    }

    [Fact]
    public void R_GEN_04_la_vista_dice_si_esta_el_modo_manual()
    {
        var j = Juego.EnRonda1();
        Assert.False(j.Tablero.Comun.ModoManual);

        j.Y(C.Manual(true));

        Assert.True(j.Tablero.Comun.ModoManual);
        Assert.True(j.Staff.Comun.ModoManual);
    }

    [Fact]
    public void R_DES_03_la_vista_dice_cual_pregunta_de_desempate_va()
    {
        var j = Juego.EmpateEn200();
        Assert.Null(j.Tablero.Comun.PreguntaDesempate);

        j.Siguiente();
        Assert.Equal(1, j.Tablero.Comun.PreguntaDesempate);

        j.LlegaAlTope();
        Assert.Equal(2, j.Tablero.Comun.PreguntaDesempate);

        j.LlegaAlTope(); // sorteo: sigue siendo la 2.ª
        Assert.Equal(2, j.Tablero.Comun.PreguntaDesempate);
    }

    [Fact]
    public void La_hora_del_servidor_va_en_la_vista()
    {
        var j = Juego.EnRonda1().En(42);

        Assert.Equal(Datos.T0.AddSeconds(42).ToUnixTimeMilliseconds(), j.Tablero.Comun.AhoraEpochMs);
        Assert.Equal(j.Tablero.Comun.AhoraEpochMs, j.Staff.Comun.AhoraEpochMs);
    }

    [Fact]
    public void R_CAC_05_los_intentos_muestran_lo_dicho_en_el_cara_a_cara()
    {
        var j = Juego.EnRonda1().Y(C.Primero(Equipo.A)).Y(C.Cara(3));
        Assert.Equal([new IntentoVista(Equipo.A, "Luis", false, 3, "BUÑUELOS", 16)], j.Tablero.Comun.Intentos);

        j.Y(C.RepetidaCara()).Y(C.Cara(null));

        // El control ya es de A: el cara a cara terminó.
        Assert.Empty(j.Tablero.Comun.Intentos);
    }

    [Fact]
    public void R_CAC_13_no_esta_se_ve_como_intento_sin_texto()
    {
        var j = Juego.EnRonda1().Y(C.Primero(Equipo.B)).Y(C.Cara(null));

        var intento = Assert.Single(j.Tablero.Comun.Intentos);

        Assert.Equal(new IntentoVista(Equipo.B, "Carmen", true, null, null, null), intento);
        j.Y(C.Cara(null));
        Assert.Equal(2, j.Tablero.Comun.Intentos.Count); // sigue en muerte súbita con los dos duelistas
    }

    [Fact]
    public void ADR_0009_un_intento_sin_respuesta_revelada_no_lleva_texto_al_tablero()
    {
        var j = Juego.EnRonda1().Y(C.Primero(Equipo.A)).Y(C.Cara(3));
        // Estado artificial: el intento apunta a una respuesta que no está revelada.
        var estado = j.Estado with { Reveladas = [] };

        var tablero = j.Proyector.Tablero(estado, j.Ahora);

        var intento = Assert.Single(tablero.Comun.Intentos);
        Assert.Null(intento.Texto);
        Assert.Null(intento.Numero);
        Assert.Null(intento.Puntos);
        Assert.False(intento.NoEsta);
        Assert.DoesNotContain("BU", JsonSerializer.Serialize(tablero.Comun.Intentos), StringComparison.Ordinal);
    }

    [Fact]
    public void R_DES_02_en_el_desempate_los_intentos_quedan_a_la_vista_al_terminar()
    {
        var j = Juego.EmpateEn200().Siguiente().Y(C.Primero(Equipo.A)).Y(C.Cara(3)).Y(C.Cara(2));

        Assert.Equal(Fase.Terminada, j.Estado.Fase);
        Assert.Equal(["BUÑUELOS", "PONCHE"], j.Tablero.Comun.Intentos.Select(i => i.Texto));
    }
}
