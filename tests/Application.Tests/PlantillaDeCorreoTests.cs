namespace CienChamacos.Application.Tests;

public sealed class PlantillaDeCorreoTests
{
    [Fact]
    public void Muestra_el_codigo_destacado_el_titulo_y_los_parrafos()
    {
        var html = PlantillaDeCorreo.Armar("Tu código", ["Vence en 15 minutos."], "123456");

        Assert.Contains("123456", html, StringComparison.Ordinal);
        Assert.Contains("Tu código", html, StringComparison.Ordinal);
        Assert.Contains("Vence en 15 minutos.", html, StringComparison.Ordinal);
        Assert.Contains("CIEN CHAMACOS DIJERON", html, StringComparison.Ordinal);
    }

    [Fact]
    public void Escapa_el_texto_para_que_no_se_interprete_como_html()
    {
        var html = PlantillaDeCorreo.Armar("<b>x</b>", ["<script>alert(1)</script>"], "a<b&c");

        Assert.DoesNotContain("<script>", html, StringComparison.Ordinal);
        Assert.DoesNotContain("<b>x</b>", html, StringComparison.Ordinal);
        Assert.Contains("a&lt;b&amp;c", html, StringComparison.Ordinal);
    }

    [Fact]
    public void Sin_destacado_no_dibuja_el_recuadro()
    {
        var html = PlantillaDeCorreo.Armar("Aviso", ["Hola."]);

        Assert.DoesNotContain("dashed", html, StringComparison.Ordinal);
    }
}
