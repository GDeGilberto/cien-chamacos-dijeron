using CienChamacos.Api.Composicion;

namespace CienChamacos.Api.Tests;

public sealed class ArchivosEstaticosTests
{
    [Theory]
    [InlineData("deck-the-halls.opus", "audio/ogg")]
    [InlineData("a.mp3", "audio/mpeg")]
    public void Las_canciones_se_sirven_con_su_tipo(string archivo, string tipo)
    {
        Assert.True(ServiciosDelJuego.TiposDeContenido().TryGetContentType(archivo, out var obtenido));
        Assert.Equal(tipo, obtenido);
    }
}
