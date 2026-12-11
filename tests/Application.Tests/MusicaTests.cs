using System.Net;
using System.Security.Cryptography;
using System.Text;
using CienChamacos.Infrastructure;
using CienChamacos.Infrastructure.Musica;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace CienChamacos.Pruebas;

/// <summary>D-49: catálogo de música y descarga a pedido (con un servidor falso: nada sale a internet).</summary>
public sealed class MusicaTests : IDisposable
{
    private const string Id = "pista-de-prueba";
    private const string UrlBuena = "https://incompetech.com/musica/pista.mp3";

    private static readonly byte[] Contenido = Encoding.UTF8.GetBytes(new string('m', 5000));

    private readonly string _carpeta = Path.Combine(Path.GetTempPath(), "ccd-musica-" + Guid.NewGuid().ToString("N"));

    public void Dispose()
    {
        try
        {
            Directory.Delete(_carpeta, recursive: true);
        }
        catch (DirectoryNotFoundException)
        {
            // Nunca se creó: no hubo descarga.
        }
    }

    private static string Sha(byte[] datos) => Convert.ToHexStringLower(SHA256.HashData(datos));

    private static string Entrada(string id, string url, string sha, long bytes, bool porDefecto = false, string extension = ".mp3") =>
        $$"""
        {"id":"{{id}}","titulo":"T","autor":"A","licencia":"CC-BY 4.0","urlLicencia":"https://creativecommons.org/licenses/by/4.0/",
         "requiereAtribucion":true,"atribucion":"x","tematica":"Navideno","duracionSegundos":10,"fuente":"https://incompetech.com/",
         "url":"{{url}}","extension":"{{extension}}","bytes":{{bytes}},"sha256":"{{sha}}","vozNoVerificada":false,"descripcion":"d",
         "porDefecto":{{(porDefecto ? "true" : "false")}}}
        """;

    private static string Defecto() => Entrada("la-default", "https://opengameart.org/x.ogg", new string('a', 64), 100, porDefecto: true, extension: ".ogg");

    private static CatalogoDeMusica Catalogo(string sha, long bytes = 5000) =>
        CatalogoDeMusica.Parsear($"[{Defecto()},{Entrada(Id, UrlBuena, sha, bytes)}]");

    private ServicioDeMusica Servicio(CatalogoDeMusica catalogo, Func<HttpRequestMessage, HttpResponseMessage> responder) =>
        new(
            Options.Create(new OpcionesDelJuego { CarpetaMusica = _carpeta }),
            new FabricaFalsa(new ManejadorFalso(responder)),
            catalogo,
            NullLogger<ServicioDeMusica>.Instance);

    private static HttpResponseMessage Ok(byte[] datos) => new(HttpStatusCode.OK) { Content = new ByteArrayContent(datos) };

    private string[] Archivos() => Directory.Exists(_carpeta) ? [.. Directory.GetFiles(_carpeta).Select(Path.GetFileName)!] : [];

    // ---------- catálogo ----------

    [Fact]
    public void D49_el_catalogo_embebido_es_valido()
    {
        var catalogo = CatalogoDeMusica.Cargar();

        Assert.Equal(28, catalogo.Pistas.Count);
        Assert.Equal(catalogo.Pistas.Count, catalogo.Pistas.Select(p => p.Id).Distinct().Count());
        Assert.Single(catalogo.Pistas, p => p.PorDefecto);
        Assert.Equal("deck-the-halls-dizzy-crow", catalogo.PorDefecto.Id);
        Assert.All(catalogo.Pistas, p =>
        {
            var url = new Uri(p.Url);
            Assert.Equal("https", url.Scheme);
            Assert.Contains(url.Host, CatalogoDeMusica.HostsPermitidos);
            Assert.Matches("^[0-9a-f]{64}$", p.Sha256);
            Assert.NotEmpty(p.Autor);
            Assert.NotEmpty(p.Licencia);
            Assert.NotEmpty(p.Fuente);
        });
    }

    [Theory]
    [InlineData("id_repetido")]
    [InlineData("dos_por_defecto")]
    [InlineData("host_no_permitido")]
    [InlineData("http_plano")]
    [InlineData("ip_literal")]
    [InlineData("sha_corto")]
    [InlineData("id_con_ruta")]
    [InlineData("extension_rara")]
    [InlineData("sin_por_defecto")]
    public void D49_un_catalogo_invalido_no_se_carga(string caso)
    {
        var sha = new string('b', 64);
        var json = caso switch
        {
            "id_repetido" => $"[{Defecto()},{Entrada(Id, UrlBuena, sha, 10)},{Entrada(Id, UrlBuena, sha, 10)}]",
            "dos_por_defecto" => $"[{Defecto()},{Entrada(Id, UrlBuena, sha, 10, porDefecto: true)}]",
            "host_no_permitido" => $"[{Defecto()},{Entrada(Id, "https://evil.example.com/a.mp3", sha, 10)}]",
            "http_plano" => $"[{Defecto()},{Entrada(Id, "http://incompetech.com/a.mp3", sha, 10)}]",
            "ip_literal" => $"[{Defecto()},{Entrada(Id, "https://127.0.0.1/a.mp3", sha, 10)}]",
            "sha_corto" => $"[{Defecto()},{Entrada(Id, UrlBuena, "abc", 10)}]",
            "id_con_ruta" => $"[{Defecto()},{Entrada("../../etc/x", UrlBuena, sha, 10)}]",
            "extension_rara" => $"[{Defecto()},{Entrada(Id, UrlBuena, sha, 10, extension: ".exe")}]",
            _ => $"[{Entrada(Id, UrlBuena, sha, 10)}]",
        };

        Assert.Throws<InvalidDataException>(() => CatalogoDeMusica.Parsear(json));
    }

    [Theory]
    [InlineData("127.0.0.1", false)]
    [InlineData("10.1.2.3", false)]
    [InlineData("172.20.0.5", false)]
    [InlineData("192.168.1.50", false)]
    [InlineData("169.254.169.254", false)]
    [InlineData("100.64.0.1", false)]
    [InlineData("0.0.0.0", false)]
    [InlineData("::1", false)]
    [InlineData("fe80::1", false)]
    [InlineData("fd00::1", false)]
    [InlineData("::ffff:10.0.0.1", false)]
    [InlineData("8.8.8.8", true)]
    [InlineData("172.32.0.1", true)]
    [InlineData("2606:4700:4700::1111", true)]
    public void D49_solo_se_conecta_a_ips_publicas(string ip, bool esperada) =>
        Assert.Equal(esperada, ConexionSegura.EsPublica(IPAddress.Parse(ip)));

    // ---------- descarga ----------

    [Fact]
    public async Task D49_descarga_feliz_deja_el_archivo_y_ningun_temporal()
    {
        var servicio = Servicio(Catalogo(Sha(Contenido)), _ => Ok(Contenido));

        var r = await servicio.DescargarAsync(Id, default);

        Assert.Equal(EstadoDeMusica.Ok, r.Estado);
        Assert.True(r.Pista!.Descargada);
        Assert.Equal([Id + ".mp3"], Archivos());
        Assert.Equal(Contenido, await File.ReadAllBytesAsync(Path.Combine(_carpeta, Id + ".mp3")));
        Assert.NotNull(servicio.RutaDeArchivo(Id));
    }

    [Fact]
    public async Task D49_si_ya_esta_descargada_no_vuelve_a_bajarla()
    {
        var llamadas = 0;
        var servicio = Servicio(Catalogo(Sha(Contenido)), _ =>
        {
            llamadas++;
            return Ok(Contenido);
        });

        await servicio.DescargarAsync(Id, default);
        var r = await servicio.DescargarAsync(Id, default);

        Assert.Equal(EstadoDeMusica.Ok, r.Estado);
        Assert.Equal(1, llamadas);
    }

    [Fact]
    public async Task D49_si_el_hash_no_coincide_falla_y_no_deja_archivos()
    {
        var servicio = Servicio(Catalogo(new string('0', 64)), _ => Ok(Contenido));

        var r = await servicio.DescargarAsync(Id, default);

        Assert.Equal(EstadoDeMusica.FalloDeFuente, r.Estado);
        Assert.Contains("cambió", r.Motivo);
        Assert.Empty(Archivos());
        Assert.False(servicio.Obtener(Id)!.Descargada);
    }

    [Fact]
    public async Task D49_corta_la_lectura_si_pasa_del_tope_de_bytes()
    {
        // El catálogo dice 1000 bytes (tope 1010) y la fuente manda 5000, sin Content-Length que avise de antemano.
        var servicio = Servicio(Catalogo(Sha(Contenido), bytes: 1000), _ => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StreamContent(new FlujoSinLongitud(Contenido)),
        });

        var r = await servicio.DescargarAsync(Id, default);

        Assert.Equal(EstadoDeMusica.FalloDeFuente, r.Estado);
        Assert.Contains("más grande", r.Motivo);
        Assert.Empty(Archivos());
    }

    [Fact]
    public async Task D49_rechaza_sin_leer_si_content_length_pasa_del_tope()
    {
        var servicio = Servicio(Catalogo(Sha(Contenido), bytes: 1000), _ => Ok(Contenido));

        var r = await servicio.DescargarAsync(Id, default);

        Assert.Equal(EstadoDeMusica.FalloDeFuente, r.Estado);
        Assert.Empty(Archivos());
    }

    [Theory]
    [InlineData("https://evil.example.com/a.mp3")]
    [InlineData("http://incompetech.com/a.mp3")]
    [InlineData("https://127.0.0.1/a.mp3")]
    public async Task D49_una_redireccion_a_un_destino_no_permitido_se_rechaza(string destino)
    {
        var pedidos = new List<Uri>();
        var servicio = Servicio(Catalogo(Sha(Contenido)), p =>
        {
            pedidos.Add(p.RequestUri!);
            return new HttpResponseMessage(HttpStatusCode.Found) { Headers = { Location = new Uri(destino) } };
        });

        var r = await servicio.DescargarAsync(Id, default);

        Assert.Equal(EstadoDeMusica.FalloDeFuente, r.Estado);
        Assert.Single(pedidos); // nunca llegó a pedir el destino
        Assert.Empty(Archivos());
    }

    [Fact]
    public async Task D49_una_redireccion_a_un_host_permitido_se_sigue_a_mano()
    {
        var servicio = Servicio(Catalogo(Sha(Contenido)), p => p.RequestUri!.AbsolutePath == "/musica/pista.mp3"
            ? new HttpResponseMessage(HttpStatusCode.Moved) { Headers = { Location = new Uri("/otra/ruta.mp3", UriKind.Relative) } }
            : Ok(Contenido));

        var r = await servicio.DescargarAsync(Id, default);

        Assert.Equal(EstadoDeMusica.Ok, r.Estado);
    }

    [Fact]
    public async Task D49_no_sigue_mas_de_tres_redirecciones()
    {
        var servicio = Servicio(Catalogo(Sha(Contenido)), _ =>
            new HttpResponseMessage(HttpStatusCode.Found) { Headers = { Location = new Uri(UrlBuena) } });

        var r = await servicio.DescargarAsync(Id, default);

        Assert.Equal(EstadoDeMusica.FalloDeFuente, r.Estado);
    }

    [Fact]
    public async Task D49_si_la_fuente_responde_error_falla_con_502()
    {
        var servicio = Servicio(Catalogo(Sha(Contenido)), _ => new HttpResponseMessage(HttpStatusCode.NotFound));

        var r = await servicio.DescargarAsync(Id, default);

        Assert.Equal(EstadoDeMusica.FalloDeFuente, r.Estado);
        Assert.Empty(Archivos());
    }

    [Fact]
    public async Task D49_un_id_desconocido_no_toca_la_red_ni_el_disco()
    {
        var servicio = Servicio(Catalogo(Sha(Contenido)), _ => throw new InvalidOperationException("no debe pedir nada"));

        foreach (var id in new[] { "no-existe", "../../etc/passwd", "", null })
        {
            Assert.Equal(EstadoDeMusica.Desconocida, (await servicio.DescargarAsync(id, default)).Estado);
            Assert.Equal(EstadoDeMusica.Desconocida, (await servicio.EliminarAsync(id, default)).Estado);
            Assert.Null(servicio.RutaDeArchivo(id));
        }

        Assert.False(Directory.Exists(_carpeta));
    }

    [Fact]
    public async Task D49_la_segunda_descarga_simultanea_responde_en_curso()
    {
        var liberar = new TaskCompletionSource();
        var empezo = new TaskCompletionSource();
        var servicio = Servicio(Catalogo(Sha(Contenido)), _ =>
        {
            empezo.SetResult();
            liberar.Task.GetAwaiter().GetResult();
            return Ok(Contenido);
        });

        var primera = Task.Run(() => servicio.DescargarAsync(Id, default));
        await empezo.Task;
        var segunda = await servicio.DescargarAsync(Id, default);
        var eliminar = await servicio.EliminarAsync(Id, default);
        liberar.SetResult();

        Assert.Equal(EstadoDeMusica.EnCurso, segunda.Estado);
        Assert.Equal(EstadoDeMusica.EnCurso, eliminar.Estado);
        Assert.Equal(EstadoDeMusica.Ok, (await primera).Estado);
    }

    // ---------- listar, eliminar, limpiar ----------

    [Fact]
    public async Task D49_la_lista_marca_descargada_la_por_defecto_y_las_que_estan_en_disco()
    {
        var servicio = Servicio(Catalogo(Sha(Contenido)), _ => Ok(Contenido));

        var antes = servicio.Listar();
        await servicio.DescargarAsync(Id, default);
        var despues = servicio.Listar();

        Assert.True(antes.Single(p => p.Pista.PorDefecto).Descargada);
        Assert.False(antes.Single(p => p.Pista.Id == Id).Descargada);
        Assert.True(despues.Single(p => p.Pista.Id == Id).Descargada);
    }

    [Fact]
    public async Task D49_eliminar_borra_la_descargada_y_no_deja_borrar_la_por_defecto()
    {
        var servicio = Servicio(Catalogo(Sha(Contenido)), _ => Ok(Contenido));
        await servicio.DescargarAsync(Id, default);

        Assert.Equal(EstadoDeMusica.Ok, (await servicio.EliminarAsync(Id, default)).Estado);
        Assert.Empty(Archivos());
        Assert.Equal(EstadoDeMusica.EsPorDefecto, (await servicio.EliminarAsync("la-default", default)).Estado);
        Assert.Null(servicio.RutaDeArchivo("la-default")); // la default sale por la ruta estática del sitio
    }

    [Fact]
    public void D49_al_arrancar_se_borran_los_part_huerfanos_y_nada_mas()
    {
        Directory.CreateDirectory(_carpeta);
        File.WriteAllText(Path.Combine(_carpeta, Id + ".mp3.part"), "a medias");
        File.WriteAllText(Path.Combine(_carpeta, "otra.mp3"), "completa");
        var servicio = Servicio(Catalogo(Sha(Contenido)), _ => Ok(Contenido));

        servicio.LimpiarTemporales();

        Assert.Equal(["otra.mp3"], Archivos());
    }

    // ---------- dobles ----------

    private sealed class ManejadorFalso(Func<HttpRequestMessage, HttpResponseMessage> responder) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromResult(responder(request));
    }

    private sealed class FabricaFalsa(HttpMessageHandler manejador) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(manejador, disposeHandler: false);
    }

    /// <summary>Flujo sin longitud conocida (como una respuesta chunked).</summary>
    private sealed class FlujoSinLongitud(byte[] datos) : MemoryStream(datos)
    {
        public override bool CanSeek => false;
    }
}
