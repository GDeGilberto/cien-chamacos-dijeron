using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using CienChamacos.Application;
using CienChamacos.Domain;
using CienChamacos.Infrastructure.Musica;
using Microsoft.Extensions.DependencyInjection;

namespace CienChamacos.Api.Tests;

/// <summary>D-49 de punta a punta: <c>/api/musica</c> (catálogo, descarga solo staff, archivo con Range) y la canción en la partida.</summary>
public sealed class MusicaApiTests : IDisposable
{
    private const string Buena = "pista-buena";
    private const string Mala = "pista-mala";

    private static readonly byte[] Contenido = Encoding.UTF8.GetBytes(new string('m', 4000));

    private readonly FabricaDeJuego _fabrica;

    public MusicaApiTests() => _fabrica = Crear();

    public void Dispose() => _fabrica.Dispose();

    private static string Entrada(string id, string sha, bool porDefecto = false, string extension = ".mp3") =>
        $$"""
        {"id":"{{id}}","titulo":"T","autor":"A","licencia":"CC-BY 4.0","urlLicencia":"https://creativecommons.org/licenses/by/4.0/",
         "requiereAtribucion":true,"atribucion":"x","tematica":"Navideno","duracionSegundos":10,"fuente":"https://incompetech.com/",
         "url":"https://incompetech.com/musica/{{id}}{{extension}}","extension":"{{extension}}","bytes":{{Contenido.Length}},"sha256":"{{sha}}",
         "vozNoVerificada":false,"descripcion":"d","porDefecto":{{(porDefecto ? "true" : "false")}}}
        """;

    /// <summary>Catálogo de 3 pistas y una fuente falsa: la buena coincide con su hash; la mala, no.</summary>
    private static FabricaDeJuego Crear()
    {
        var sha = Convert.ToHexStringLower(SHA256.HashData(Contenido));
        var catalogo = CatalogoDeMusica.Parsear(
            $"[{Entrada("deck-the-halls-dizzy-crow", new string('a', 64), porDefecto: true, extension: ".ogg")},{Entrada(Buena, sha)},{Entrada(Mala, new string('0', 64))}]");
        return new FabricaDeJuego
        {
            UsarMotorReal = true,
            ServiciosExtra = s =>
            {
                s.AddSingleton(catalogo);
                s.AddHttpClient(ServicioDeMusica.NombreCliente)
                    .ConfigurePrimaryHttpMessageHandler(() => new FuenteFalsa());
            },
        };
    }

    private sealed class FuenteFalsa : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(Contenido) });
    }

    private async Task<HttpResponseMessage> PedirAsync(HttpMethod metodo, string ruta, Rol? rol = null, Action<HttpRequestMessage>? ajustar = null)
    {
        using var cliente = _fabrica.ClienteSinCookies();
        using var solicitud = new HttpRequestMessage(metodo, ruta);
        if (rol is { } r)
        {
            solicitud.Headers.Add("Cookie", await _fabrica.IniciarSesionAsync(r, r == Rol.Staff ? FabricaDeJuego.PinStaff : FabricaDeJuego.PinPresentador));
        }

        ajustar?.Invoke(solicitud);
        return await cliente.SendAsync(solicitud);
    }

    private async Task<HttpResponseMessage> CrearPartidaAsync(string? musica)
    {
        var cookie = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        using var cliente = _fabrica.ClienteSinCookies();
        using var solicitud = new HttpRequestMessage(HttpMethod.Post, "/api/partidas")
        {
            Content = JsonContent.Create(new { equipoA = new { nombre = "A" }, equipoB = new { nombre = "B" }, musica }),
        };
        solicitud.Headers.Add("Cookie", cookie);
        return await cliente.SendAsync(solicitud);
    }

    private static async Task<string> PartidaIdAsync(HttpResponseMessage r) =>
        (await r.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("partidaId").GetString()!;

    [Fact]
    public async Task D49_la_lista_es_publica_sin_cache_y_trae_el_estado_de_cada_pista()
    {
        using var r = await PedirAsync(HttpMethod.Get, "/api/musica");

        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        Assert.Contains("no-store", r.Headers.CacheControl!.ToString());
        var lista = await r.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(3, lista.GetArrayLength());
        var defecto = lista.EnumerateArray().Single(p => p.GetProperty("porDefecto").GetBoolean());
        Assert.True(defecto.GetProperty("descargada").GetBoolean());
        Assert.False(lista.EnumerateArray().Single(p => p.GetProperty("id").GetString() == Buena).GetProperty("descargada").GetBoolean());
    }

    [Fact]
    public async Task D49_descargar_exige_staff()
    {
        using var sinSesion = await PedirAsync(HttpMethod.Post, $"/api/musica/{Buena}/descargar");
        using var presentador = await PedirAsync(HttpMethod.Post, $"/api/musica/{Buena}/descargar", Rol.Presentador);
        using var borrarSinSesion = await PedirAsync(HttpMethod.Delete, $"/api/musica/{Buena}");

        Assert.Equal(HttpStatusCode.Unauthorized, sinSesion.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, presentador.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, borrarSinSesion.StatusCode);
        Assert.False(File.Exists(Path.Combine(_fabrica.CarpetaMusica, Buena + ".mp3")));
    }

    [Fact]
    public async Task D49_el_staff_descarga_y_el_archivo_se_sirve_con_range()
    {
        using var antes = await PedirAsync(HttpMethod.Get, $"/api/musica/{Buena}/archivo");
        using var descarga = await PedirAsync(HttpMethod.Post, $"/api/musica/{Buena}/descargar", Rol.Staff);
        using var otraVez = await PedirAsync(HttpMethod.Post, $"/api/musica/{Buena}/descargar", Rol.Staff);
        using var completo = await PedirAsync(HttpMethod.Get, $"/api/musica/{Buena}/archivo");
        using var parcial = await PedirAsync(HttpMethod.Get, $"/api/musica/{Buena}/archivo", ajustar: s => s.Headers.Range = new RangeHeaderValue(0, 99));

        Assert.Equal(HttpStatusCode.NotFound, antes.StatusCode);
        Assert.Equal(HttpStatusCode.OK, descarga.StatusCode);
        Assert.True((await descarga.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("descargada").GetBoolean());
        Assert.Equal(HttpStatusCode.OK, otraVez.StatusCode);
        Assert.Equal(HttpStatusCode.OK, completo.StatusCode);
        Assert.Equal("audio/mpeg", completo.Content.Headers.ContentType!.MediaType);
        Assert.Equal(Contenido, await completo.Content.ReadAsByteArrayAsync());
        Assert.Equal(HttpStatusCode.PartialContent, parcial.StatusCode);
        Assert.Equal(100, (await parcial.Content.ReadAsByteArrayAsync()).Length);
    }

    [Fact]
    public async Task D49_si_la_fuente_cambio_responde_502_y_no_deja_archivo()
    {
        using var r = await PedirAsync(HttpMethod.Post, $"/api/musica/{Mala}/descargar", Rol.Staff);

        Assert.Equal(HttpStatusCode.BadGateway, r.StatusCode);
        Assert.Contains("cambió", (await r.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString());
        Assert.False(Directory.Exists(_fabrica.CarpetaMusica) && Directory.GetFiles(_fabrica.CarpetaMusica).Length > 0);
    }

    [Fact]
    public async Task D49_ids_desconocidos_y_la_por_defecto()
    {
        using var desconocida = await PedirAsync(HttpMethod.Post, "/api/musica/no-existe/descargar", Rol.Staff);
        using var borrarDesconocida = await PedirAsync(HttpMethod.Delete, "/api/musica/no-existe", Rol.Staff);
        using var borrarDefault = await PedirAsync(HttpMethod.Delete, "/api/musica/deck-the-halls-dizzy-crow", Rol.Staff);
        using var archivoDefault = await PedirAsync(HttpMethod.Get, "/api/musica/deck-the-halls-dizzy-crow/archivo");
        using var archivoDesconocido = await PedirAsync(HttpMethod.Get, "/api/musica/..%2F..%2Fappsettings.json/archivo");

        Assert.Equal(HttpStatusCode.NotFound, desconocida.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, borrarDesconocida.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, borrarDefault.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, archivoDefault.StatusCode); // sale por /musica/deck-the-halls.opus
        Assert.Equal(HttpStatusCode.NotFound, archivoDesconocido.StatusCode);
    }

    [Fact]
    public async Task D49_el_staff_elimina_una_descargada()
    {
        (await PedirAsync(HttpMethod.Post, $"/api/musica/{Buena}/descargar", Rol.Staff)).Dispose();

        using var borrar = await PedirAsync(HttpMethod.Delete, $"/api/musica/{Buena}", Rol.Staff);
        using var archivo = await PedirAsync(HttpMethod.Get, $"/api/musica/{Buena}/archivo");

        Assert.Equal(HttpStatusCode.NoContent, borrar.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, archivo.StatusCode);
    }

    [Fact]
    public async Task D49_crear_partida_con_musica_desconocida_o_no_descargada_es_400()
    {
        using var desconocida = await CrearPartidaAsync("no-existe");
        using var sinDescargar = await CrearPartidaAsync(Buena);

        Assert.Equal(HttpStatusCode.BadRequest, desconocida.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, sinDescargar.StatusCode);
        var errores = (await sinDescargar.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errors");
        Assert.Contains("no está descargada en el servidor", errores.GetProperty("musica")[0].GetString());
        Assert.True((await desconocida.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errors").TryGetProperty("musica", out _));
    }

    [Fact]
    public async Task D49_una_descargada_se_guarda_y_la_vista_de_los_tres_roles_la_trae()
    {
        (await PedirAsync(HttpMethod.Post, $"/api/musica/{Buena}/descargar", Rol.Staff)).Dispose();

        using var r = await CrearPartidaAsync(Buena);
        var id = await PartidaIdAsync(r);

        Assert.Equal(Buena, (await _fabrica.Services.GetRequiredService<ILogDeEventos>().LeerAsync(id, default))!.Config.MusicaDePartida());
        var cookieStaff = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        var cookiePresentador = await _fabrica.IniciarSesionAsync(Rol.Presentador, FabricaDeJuego.PinPresentador);
        foreach (var (rol, cookie) in new[] { (Rol.Tablero, null), (Rol.Staff, cookieStaff), (Rol.Presentador, cookiePresentador) })
        {
            await using var pantalla = await _fabrica.ConectarAsync(cookie);
            var vista = await pantalla.UnirseAsync(id, rol);
            Assert.Equal(Buena, vista.GetProperty("payload").GetProperty("comun").GetProperty("musica").GetString());
        }
    }

    [Theory]
    [InlineData(null)]
    [InlineData("deck-the-halls-dizzy-crow")]
    public async Task D49_sin_elegir_o_con_la_por_defecto_la_vista_trae_la_por_defecto(string? musica)
    {
        using var r = await CrearPartidaAsync(musica);
        var id = await PartidaIdAsync(r);

        await using var tablero = await _fabrica.ConectarAsync();
        var vista = await tablero.UnirseAsync(id, Rol.Tablero);

        Assert.Equal("deck-the-halls-dizzy-crow", vista.GetProperty("payload").GetProperty("comun").GetProperty("musica").GetString());
    }
}
