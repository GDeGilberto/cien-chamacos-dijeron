using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using CienChamacos.Domain;
using CienChamacos.Infrastructure.Persistencia;

namespace CienChamacos.Api.Tests;

/// <summary>D-40, R-ADM-03: <c>/api/preguntas</c> solo para cuentas admin (no el PIN, ni un árbitro de sala, ni una cuenta sin rol); edita el CSV y no deja que el tablero ni el presentador lean respuestas.</summary>
public sealed class PreguntasApiTests : IDisposable
{
    private const string Cuerpo = """
        {"categoria":"Posada","pregunta":"Nombra algo nuevo","respuestas":[{"texto":"Uno","puntos":30},{"texto":"Dos","puntos":20},{"texto":"Tres","puntos":10}]}
        """;

    private readonly FabricaDeJuego _fabrica = new();

    private string Csv => Path.Combine(_fabrica.Carpeta, "preguntas.csv");

    private static HttpRequestMessage Pedir(HttpMethod metodo, string url, string? cookie, HttpContent? contenido = null)
    {
        var s = new HttpRequestMessage(metodo, url) { Content = contenido };
        if (cookie is not null)
        {
            s.Headers.Add("Cookie", cookie);
        }

        return s;
    }

    private static StringContent Json(string texto) => new(texto, Encoding.UTF8, "application/json");

    private async Task<HttpResponseMessage> EnviarAsync(HttpMethod metodo, string url, string? cookie, HttpContent? contenido = null)
    {
        using var cliente = _fabrica.ClienteSinCookies();
        using var solicitud = Pedir(metodo, url, cookie, contenido);
        return await cliente.SendAsync(solicitud);
    }

    [Theory]
    [InlineData("GET", "/api/preguntas")]
    [InlineData("POST", "/api/preguntas")]
    [InlineData("PUT", "/api/preguntas/P1")]
    [InlineData("DELETE", "/api/preguntas/P1")]
    [InlineData("POST", "/api/preguntas/importar")]
    [InlineData("PUT", "/api/preguntas/orden")]
    [InlineData("POST", "/api/preguntas/revolver")]
    [InlineData("GET", "/api/preguntas/exportar")]
    public async Task Sin_sesion_el_tablero_da_401_y_nunca_ve_respuestas(string metodo, string url)
    {
        using var r = await EnviarAsync(new HttpMethod(metodo), url, cookie: null, metodo is "GET" or "DELETE" ? null : Json(Cuerpo));

        Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode);
        Assert.DoesNotContain("CENTINELA", await r.Content.ReadAsStringAsync(), StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("GET", "/api/preguntas")]
    [InlineData("POST", "/api/preguntas")]
    [InlineData("PUT", "/api/preguntas/P1")]
    [InlineData("DELETE", "/api/preguntas/P1")]
    [InlineData("POST", "/api/preguntas/importar")]
    [InlineData("PUT", "/api/preguntas/orden")]
    [InlineData("POST", "/api/preguntas/revolver")]
    [InlineData("GET", "/api/preguntas/exportar")]
    public async Task El_presentador_da_403_y_no_ve_respuestas(string metodo, string url)
    {
        var cookie = await _fabrica.IniciarSesionAsync(Rol.Presentador, FabricaDeJuego.PinPresentador);

        using var r = await EnviarAsync(new HttpMethod(metodo), url, cookie, metodo is "GET" or "DELETE" ? null : Json(Cuerpo));

        Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode);
        Assert.DoesNotContain("CENTINELA", await r.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        Assert.Contains("CENTINELA_TAMALES", await File.ReadAllTextAsync(Csv), StringComparison.Ordinal); // el archivo sigue igual
    }

    [Theory]
    [InlineData("GET", "/api/preguntas")]
    [InlineData("POST", "/api/preguntas")]
    [InlineData("PUT", "/api/preguntas/P1")]
    [InlineData("DELETE", "/api/preguntas/P1")]
    [InlineData("POST", "/api/preguntas/importar")]
    [InlineData("PUT", "/api/preguntas/orden")]
    [InlineData("POST", "/api/preguntas/revolver")]
    [InlineData("GET", "/api/preguntas/exportar")]
    public async Task R_ADM_03_el_pin_de_staff_ya_no_abre_las_preguntas(string metodo, string url)
    {
        var cookie = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);

        using var r = await EnviarAsync(new HttpMethod(metodo), url, cookie, metodo is "GET" or "DELETE" ? null : Json(Cuerpo));

        Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode);
        Assert.DoesNotContain("CENTINELA", await r.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        Assert.Contains("CENTINELA_TAMALES", await File.ReadAllTextAsync(Csv), StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("GET", "/api/preguntas")]
    [InlineData("POST", "/api/preguntas")]
    [InlineData("DELETE", "/api/preguntas/P1")]
    [InlineData("GET", "/api/preguntas/exportar")]
    public async Task R_ADM_03_una_cuenta_sin_rol_no_toca_las_preguntas(string metodo, string url)
    {
        var cookie = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Ninguno, "ana@correo.com");

        using var r = await EnviarAsync(new HttpMethod(metodo), url, cookie, metodo is "GET" or "DELETE" ? null : Json(Cuerpo));

        Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode);
        Assert.DoesNotContain("CENTINELA", await r.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        Assert.Contains("CENTINELA_TAMALES", await File.ReadAllTextAsync(Csv), StringComparison.Ordinal);
    }

    [Fact]
    public async Task R_ADM_03_el_superadmin_tambien_administra_las_preguntas()
    {
        var cookie = await _fabrica.IniciarSesionDeAdminAsync(RolDeCuenta.Superadmin, "dueno@correo.com");

        using var r = await EnviarAsync(HttpMethod.Get, "/api/preguntas", cookie);

        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
    }

    [Fact]
    public async Task El_staff_lista_con_id_categoria_pregunta_y_respuestas_con_puntos()
    {
        var cookie = await _fabrica.IniciarSesionDeAdminAsync();

        using var r = await EnviarAsync(HttpMethod.Get, "/api/preguntas", cookie);

        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        Assert.Equal("no-store", r.Headers.CacheControl?.ToString());
        var cuerpo = await r.Content.ReadFromJsonAsync<JsonElement>();
        var p = cuerpo.GetProperty("preguntas")[0];
        Assert.Equal("P1", p.GetProperty("id").GetString());
        Assert.Equal("Posada", p.GetProperty("categoria").GetString());
        Assert.Equal("CENTINELA_TAMALES", p.GetProperty("respuestas")[0].GetProperty("texto").GetString());
        Assert.Equal(30, p.GetProperty("respuestas")[0].GetProperty("puntos").GetInt32());
        Assert.Equal(1, cuerpo.GetProperty("total").GetInt32());
        Assert.Equal(8, cuerpo.GetProperty("minimoParaEmpezar").GetInt32());
        Assert.NotEqual(JsonValueKind.Null, cuerpo.GetProperty("advertencia").ValueKind);
    }

    [Fact]
    public async Task El_staff_crea_edita_y_elimina_y_el_archivo_lo_refleja()
    {
        var cookie = await _fabrica.IniciarSesionDeAdminAsync();

        using var creada = await EnviarAsync(HttpMethod.Post, "/api/preguntas", cookie, Json(Cuerpo));
        Assert.Equal(HttpStatusCode.Created, creada.StatusCode);
        var id = (await creada.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("pregunta").GetProperty("id").GetString()!;
        Assert.Equal("P2", id); // sigue el ancho de los ids que ya hay (P1)
        Assert.Contains("Nombra algo nuevo", await File.ReadAllTextAsync(Csv), StringComparison.Ordinal);

        using var editada = await EnviarAsync(HttpMethod.Put, "/api/preguntas/" + id, cookie, Json(Cuerpo.Replace("nuevo", "editado", StringComparison.Ordinal)));
        Assert.Equal(HttpStatusCode.OK, editada.StatusCode);
        Assert.Contains("Nombra algo editado", await File.ReadAllTextAsync(Csv), StringComparison.Ordinal);

        using var borrada = await EnviarAsync(HttpMethod.Delete, "/api/preguntas/" + id, cookie);
        Assert.Equal(HttpStatusCode.OK, borrada.StatusCode);
        Assert.DoesNotContain("Nombra algo editado", await File.ReadAllTextAsync(Csv), StringComparison.Ordinal);
        Assert.Equal(3, Directory.GetFiles(_fabrica.CarpetaRespaldos, "preguntas-*.csv").Length);
    }

    [Fact]
    public async Task D42_el_staff_ordena_y_revuelve_y_el_archivo_lo_refleja()
    {
        var cookie = await _fabrica.IniciarSesionDeAdminAsync();
        for (var i = 0; i < 3; i++)
        {
            using var c = await EnviarAsync(HttpMethod.Post, "/api/preguntas", cookie, Json(Cuerpo));
            Assert.Equal(HttpStatusCode.Created, c.StatusCode);
        }

        using var orden = await EnviarAsync(HttpMethod.Put, "/api/preguntas/orden", cookie, Json("""{"ids":["P4","P2","P1","P3"]}"""));

        Assert.Equal(HttpStatusCode.OK, orden.StatusCode);
        Assert.Equal("no-store", orden.Headers.CacheControl?.ToString());
        var cuerpo = await orden.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(["P4", "P2", "P1", "P3"], cuerpo.GetProperty("preguntas").EnumerateArray().Select(p => p.GetProperty("id").GetString()));
        Assert.Equal(4, cuerpo.GetProperty("total").GetInt32());
        Assert.Equal(["P4", "P2", "P1", "P3"], File.ReadAllLines(Csv).Skip(1).Select(l => l.Split(',')[0]));

        using var revuelto = await EnviarAsync(HttpMethod.Post, "/api/preguntas/revolver", cookie);

        Assert.Equal(HttpStatusCode.OK, revuelto.StatusCode);
        var nuevo = File.ReadAllLines(Csv).Skip(1).Select(l => l.Split(',')[0]).ToArray();
        Assert.NotEqual(["P4", "P2", "P1", "P3"], nuevo);
        Assert.Equal(["P1", "P2", "P3", "P4"], nuevo.Order());
    }

    [Theory]
    [InlineData("""{"ids":["P1","P1"]}""", HttpStatusCode.BadRequest)]
    [InlineData("""{"ids":[]}""", HttpStatusCode.BadRequest)]
    [InlineData("{}", HttpStatusCode.BadRequest)]
    [InlineData("""{"ids":["P1","P9"]}""", HttpStatusCode.Conflict)]
    [InlineData("""{"ids":["P2"]}""", HttpStatusCode.Conflict)]
    public async Task D42_un_orden_que_no_son_los_mismos_ids_da_400_o_409_y_no_toca_el_archivo(string cuerpo, HttpStatusCode esperado)
    {
        var cookie = await _fabrica.IniciarSesionDeAdminAsync();
        using var c = await EnviarAsync(HttpMethod.Post, "/api/preguntas", cookie, Json(Cuerpo));
        var antes = await File.ReadAllTextAsync(Csv);

        using var r = await EnviarAsync(HttpMethod.Put, "/api/preguntas/orden", cookie, Json(cuerpo));

        Assert.Equal(esperado, r.StatusCode);
        Assert.Equal(antes, await File.ReadAllTextAsync(Csv));
    }

    [Fact]
    public async Task Una_pregunta_invalida_da_400_con_el_motivo_y_un_id_inexistente_404()
    {
        var cookie = await _fabrica.IniciarSesionDeAdminAsync();
        var repetidos = """{"categoria":"X","pregunta":"Y","respuestas":[{"texto":"A","puntos":5},{"texto":"B","puntos":5},{"texto":"C","puntos":1}]}""";

        using var mala = await EnviarAsync(HttpMethod.Post, "/api/preguntas", cookie, Json(repetidos));
        using var noExiste = await EnviarAsync(HttpMethod.Put, "/api/preguntas/NOEXISTE", cookie, Json(Cuerpo));

        Assert.Equal(HttpStatusCode.BadRequest, mala.StatusCode);
        Assert.Contains("D-08", await mala.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        Assert.Equal(HttpStatusCode.NotFound, noExiste.StatusCode);
    }

    [Fact]
    public async Task Importar_muestra_la_vista_previa_sin_aplicar_y_luego_aplica_con_una_linea_invalida()
    {
        var cookie = await _fabrica.IniciarSesionDeAdminAsync();
        const string csv = "id,categoria,pregunta,respuesta1,puntos1,respuesta2,puntos2,respuesta3,puntos3\nN1,C,Buena,A,3,B,2,C,1\nN2,C,Mala,A,3,B,3,C,1\n";

        using var previa = await EnviarAsync(HttpMethod.Post, "/api/preguntas/importar?modo=combinar", cookie, new StringContent(csv, Encoding.UTF8, "text/csv"));
        var p = await previa.Content.ReadFromJsonAsync<JsonElement>();
        Assert.False(p.GetProperty("aplicado").GetBoolean());
        Assert.Equal(1, p.GetProperty("validas").GetInt32());
        Assert.Equal(1, p.GetProperty("invalidas").GetInt32());
        Assert.Equal(3, p.GetProperty("errores")[0].GetProperty("linea").GetInt32());
        Assert.DoesNotContain("Buena", await File.ReadAllTextAsync(Csv), StringComparison.Ordinal);

        using var aplicada = await EnviarAsync(HttpMethod.Post, "/api/preguntas/importar?modo=combinar&aplicar=true", cookie, new StringContent(csv, Encoding.UTF8, "text/csv"));
        Assert.True((await aplicada.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("aplicado").GetBoolean());
        Assert.Contains("Buena", await File.ReadAllTextAsync(Csv), StringComparison.Ordinal);
        Assert.DoesNotContain("Mala", await File.ReadAllTextAsync(Csv), StringComparison.Ordinal);
    }

    [Fact]
    public async Task Importar_con_un_modo_raro_da_400_y_un_cuerpo_enorme_413()
    {
        var cookie = await _fabrica.IniciarSesionDeAdminAsync();

        using var modo = await EnviarAsync(HttpMethod.Post, "/api/preguntas/importar?modo=otro", cookie, new StringContent("x"));
        using var grande = await EnviarAsync(HttpMethod.Post, "/api/preguntas/importar", cookie, new StringContent(new string('x', (1024 * 1024) + 1)));

        Assert.Equal(HttpStatusCode.BadRequest, modo.StatusCode);
        Assert.Equal(HttpStatusCode.RequestEntityTooLarge, grande.StatusCode);
    }

    [Fact]
    public async Task Exportar_baja_un_CSV_y_neutraliza_formulas()
    {
        var cookie = await _fabrica.IniciarSesionDeAdminAsync();
        using var _ = await EnviarAsync(HttpMethod.Post, "/api/preguntas", cookie, Json(Cuerpo.Replace("Nombra algo nuevo", "=1+1", StringComparison.Ordinal)));

        using var r = await EnviarAsync(HttpMethod.Get, "/api/preguntas/exportar", cookie);

        Assert.Equal("text/csv", r.Content.Headers.ContentType?.MediaType);
        var csv = await r.Content.ReadAsStringAsync();
        Assert.StartsWith("id,categoria,pregunta,", csv, StringComparison.Ordinal);
        Assert.Contains("'=1+1", csv, StringComparison.Ordinal);
        Assert.Contains(",=1+1,", await File.ReadAllTextAsync(Csv), StringComparison.Ordinal);
    }

    [Fact]
    public async Task El_origen_ajeno_no_puede_editar()
    {
        var cookie = await _fabrica.IniciarSesionDeAdminAsync();
        using var cliente = _fabrica.ClienteSinCookies();
        using var s = Pedir(HttpMethod.Delete, "/api/preguntas/P1", cookie);
        s.Headers.Add("Origin", "http://malo.example");

        using var r = await cliente.SendAsync(s);

        Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode);
        Assert.Contains("CENTINELA_TAMALES", await File.ReadAllTextAsync(Csv), StringComparison.Ordinal);
    }

    public void Dispose()
    {
        _fabrica.Dispose();
        _fabrica.BorrarCarpeta();
    }
}
