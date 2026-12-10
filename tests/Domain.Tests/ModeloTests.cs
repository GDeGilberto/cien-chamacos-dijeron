namespace CienChamacos.Domain.Tests;

public class ModeloTests
{
    [Fact]
    public void Rival_de_A_es_B_y_viceversa()
    {
        Assert.Equal(Equipo.B, Equipo.A.Rival());
        Assert.Equal(Equipo.A, Equipo.B.Rival());
    }

    [Fact]
    public void R_GEN_01_multiplicadores_por_defecto_son_1_1_2_3()
    {
        Assert.Equal([1, 1, 2, 3], ConfigPartida.MultiplicadoresPorDefecto);
    }

    [Fact]
    public void Marcador_suma_solo_al_equipo_indicado()
    {
        var m = Marcador.Cero.Sumar(Equipo.B, 54);
        Assert.Equal(0, m.A);
        Assert.Equal(54, m.B);
    }

    [Fact]
    public void D49_sin_cancion_elegida_la_partida_usa_la_de_por_defecto()
    {
        var config = new ConfigPartida(new EquipoConfig("A", []), new EquipoConfig("B", []), [1], Tiempos.PorDefecto);

        Assert.Equal("deck-the-halls-dizzy-crow", config.MusicaDePartida());
        Assert.Equal("jingle-bells-piano", (config with { Musica = "jingle-bells-piano" }).MusicaDePartida());
    }
}
