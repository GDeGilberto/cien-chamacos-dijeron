using System.Net;
using CienChamacos.Api.Operacion;

namespace CienChamacos.Api.Tests;

public sealed class ChequeoDeSaludTests
{
    [Theory]
    [InlineData(null, null, 8080)]
    [InlineData("9090", null, 9090)]
    [InlineData("8081;8082", null, 8081)]
    [InlineData(null, "http://+:5080", 5080)]
    [InlineData(null, "http://localhost:5080;https://localhost:5443", 5080)]
    [InlineData("basura", "http://*:7000", 7000)]
    public void M11_el_puerto_sale_del_entorno_o_es_8080(string? puertos, string? urls, int esperado)
    {
        string? Entorno(string nombre) => nombre switch
        {
            "ASPNETCORE_HTTP_PORTS" => puertos,
            "ASPNETCORE_URLS" => urls,
            _ => null,
        };

        Assert.Equal(esperado, ChequeoDeSalud.Puerto(Entorno));
    }

    [Theory]
    [InlineData(HttpStatusCode.OK, 0)]
    [InlineData(HttpStatusCode.ServiceUnavailable, 1)]
    [InlineData(HttpStatusCode.NotFound, 1)]
    public async Task M11_sale_0_solo_si_salud_responde_200(HttpStatusCode codigo, int esperado)
    {
        var manejador = new Falso(_ => new HttpResponseMessage(codigo));

        Assert.Equal(esperado, await ChequeoDeSalud.EjecutarAsync(_ => "8080", manejador));
        Assert.Equal("http://127.0.0.1:8080/salud", manejador.Pedida?.ToString());
    }

    [Fact]
    public async Task M11_sale_1_si_no_se_puede_conectar()
    {
        var manejador = new Falso(_ => throw new HttpRequestException("conexión rechazada"));

        Assert.Equal(1, await ChequeoDeSalud.EjecutarAsync(_ => null, manejador));
    }

    [Fact]
    public async Task M11_sale_1_si_la_app_esta_colgada()
    {
        var colgado = new Falso(_ => throw new TaskCanceledException());

        Assert.Equal(1, await ChequeoDeSalud.EjecutarAsync(_ => null, colgado, TimeSpan.FromMilliseconds(200)));
    }

    [Fact]
    public void M11_la_bandera_se_reconoce_solo_exacta()
    {
        Assert.True(ChequeoDeSalud.Pedido(["--healthcheck"]));
        Assert.False(ChequeoDeSalud.Pedido(["--urls", "http://+:8080"]));
        Assert.False(ChequeoDeSalud.Pedido([]));
    }

    private sealed class Falso(Func<HttpRequestMessage, HttpResponseMessage> responder) : HttpMessageHandler
    {
        public Uri? Pedida { get; private set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Pedida = request.RequestUri;
            return Task.FromResult(responder(request));
        }
    }
}
