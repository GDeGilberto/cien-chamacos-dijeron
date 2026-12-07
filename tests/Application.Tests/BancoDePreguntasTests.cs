using System.Text;
using CienChamacos.Infrastructure;
using CienChamacos.Infrastructure.Preguntas;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace CienChamacos.Application.Tests;

public sealed class BancoDePreguntasTests : IDisposable
{
    private readonly string _carpeta = Path.Combine(Path.GetTempPath(), "ccd-banco-" + Guid.NewGuid().ToString("N"));
    private readonly OpcionesDelJuego _opciones;
    private readonly BancoDePreguntas _banco;

    public BancoDePreguntasTests()
    {
        Directory.CreateDirectory(_carpeta);
        _opciones = new OpcionesDelJuego
        {
            PreguntasCsv = Path.Combine(_carpeta, "preguntas.csv"),
            CarpetaRespaldos = Path.Combine(_carpeta, "respaldos"),
        };
        _banco = new BancoDePreguntas(Options.Create(_opciones), TimeProvider.System);
    }

    private static IReadOnlyList<RespuestaEditable> Respuestas(params (string Texto, decimal Puntos)[] r) =>
        [.. r.Select(x => new RespuestaEditable(x.Texto, x.Puntos))];

    private static readonly IReadOnlyList<RespuestaEditable> Tres = Respuestas(("A", 30), ("B", 20), ("C", 10));

    private string Archivo => _opciones.PreguntasCsv;

    private void Sembrar(int cuantas)
    {
        var sb = new StringBuilder(BancoDePreguntas.Encabezado).Append('\n');
        for (var i = 1; i <= cuantas; i++)
        {
            sb.Append(CultureInfoInvariant($"P{i:D2},Posada,Pregunta {i},A,30,B,20,C,10,,,,,,,,,,\n"));
        }

        File.WriteAllText(Archivo, sb.ToString(), new UTF8Encoding(false));
    }

    private static string CultureInfoInvariant(FormattableString s) => FormattableString.Invariant(s);

    [Fact]
    public async Task Sin_archivo_la_lista_parte_vacia_y_avisa_del_minimo()
    {
        var lista = await _banco.ListarAsync(default);

        Assert.Empty(lista.Preguntas);
        Assert.Contains("D-14", lista.Advertencia, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Crear_con_archivo_inexistente_lo_crea_con_encabezado_sin_BOM_y_el_primer_id()
    {
        var r = await _banco.CrearAsync("Posada", "¿Qué hay?", Tres, default);

        Assert.Equal(EstadoDeEdicion.Ok, r.Estado);
        Assert.Equal("P01", r.Pregunta!.Id);
        var bytes = File.ReadAllBytes(Archivo);
        Assert.False(bytes.Length >= 3 && bytes[0] == 0xEF && bytes[1] == 0xBB && bytes[2] == 0xBF);
        Assert.StartsWith(BancoDePreguntas.Encabezado + "\n", Encoding.UTF8.GetString(bytes), StringComparison.Ordinal);
        Assert.Contains("¿Qué hay?", Encoding.UTF8.GetString(bytes), StringComparison.Ordinal);
    }

    [Fact]
    public async Task Crear_usa_el_siguiente_numero_con_el_prefijo_y_ancho_de_los_ids_existentes()
    {
        Sembrar(9);

        var r = await _banco.CrearAsync("Navidad", "Nueva", Tres, default);

        Assert.Equal("P10", r.Pregunta!.Id);
        Assert.Equal("P11", BancoDePreguntas.SiguienteId(["P10", "P09"]));
        Assert.Equal("Q0008", BancoDePreguntas.SiguienteId(["Q0007", "Q0001"]));
        Assert.Equal("P01", BancoDePreguntas.SiguienteId([]));
    }

    [Fact]
    public async Task Crear_guarda_las_respuestas_de_mayor_a_menor_y_se_puede_volver_a_leer_con_el_lector_del_servidor()
    {
        var r = await _banco.CrearAsync("Posada", "Algo", Respuestas(("Poca", 5), ("Mucha", 50), ("Media", 20)), default);

        Assert.Equal(["Mucha", "Media", "Poca"], r.Pregunta!.Respuestas.Select(x => x.Texto));
        var releida = FuenteDePreguntasCsv.Leer(File.ReadAllText(Archivo));
        Assert.Empty(releida.Errores);
        Assert.Equal(r.Pregunta.Respuestas, releida.Preguntas.Single().Respuestas);
    }

    [Fact]
    public async Task Escapa_comas_y_comillas_y_se_leen_igual()
    {
        var texto = "Dijo \"hola, amigo\"";
        var r = await _banco.CrearAsync("A, B", texto, Respuestas(("Uno, dos", 3), ("\"Tres\"", 2), ("Cuatro", 1)), default);

        Assert.Equal(EstadoDeEdicion.Ok, r.Estado);
        var p = (await _banco.ListarAsync(default)).Preguntas.Single();
        Assert.Equal("A, B", p.Categoria);
        Assert.Equal(texto, p.Texto);
        Assert.Equal(["Uno, dos", "\"Tres\"", "Cuatro"], p.Respuestas.Select(x => x.Texto));
    }

    [Theory]
    [InlineData("menos de 3")]
    [InlineData("mas de 8")]
    [InlineData("puntos repetidos")]
    [InlineData("puntos no enteros")]
    [InlineData("puntos cero")]
    [InlineData("texto vacio")]
    [InlineData("pregunta vacia")]
    [InlineData("pregunta larguisima")]
    [InlineData("respuesta larguisima")]
    public async Task Rechaza_con_la_misma_validacion_del_lector_y_no_toca_el_archivo(string caso)
    {
        Sembrar(2);
        var antes = File.ReadAllText(Archivo);
        var pregunta = "Pregunta";
        var respuestas = Tres;
        switch (caso)
        {
            case "menos de 3": respuestas = Respuestas(("A", 2), ("B", 1)); break;
            case "mas de 8": respuestas = Respuestas([.. Enumerable.Range(1, 9).Select(i => ("R" + i, (decimal)i))]); break;
            case "puntos repetidos": respuestas = Respuestas(("A", 5), ("B", 5), ("C", 1)); break;
            case "puntos no enteros": respuestas = Respuestas(("A", 5.5m), ("B", 4), ("C", 1)); break;
            case "puntos cero": respuestas = Respuestas(("A", 0), ("B", 4), ("C", 1)); break;
            case "texto vacio": respuestas = [new RespuestaEditable("", 7), .. Tres]; break;
            case "pregunta vacia": pregunta = "  "; break;
            case "pregunta larguisima": pregunta = new string('x', FuenteDePreguntasCsv.MaximoPregunta + 1); break;
            case "respuesta larguisima": respuestas = Respuestas((new string('x', FuenteDePreguntasCsv.MaximoRespuesta + 1), 3), ("B", 2), ("C", 1)); break;
            default: throw new InvalidOperationException(caso);
        }

        var r = await _banco.CrearAsync("Posada", pregunta, respuestas, default);

        Assert.Equal(EstadoDeEdicion.Invalida, r.Estado);
        Assert.NotNull(r.Motivo);
        Assert.Equal(antes, File.ReadAllText(Archivo));
    }

    [Fact]
    public async Task Editar_cambia_la_pregunta_conserva_el_id_y_el_lugar()
    {
        Sembrar(3);

        var r = await _banco.EditarAsync("P02", "Otra", "Cambiada", Tres, default);

        Assert.Equal(EstadoDeEdicion.Ok, r.Estado);
        var lista = (await _banco.ListarAsync(default)).Preguntas;
        Assert.Equal(["P01", "P02", "P03"], lista.Select(p => p.Id));
        Assert.Equal("Cambiada", lista[1].Texto);
        Assert.Equal("Otra", lista[1].Categoria);
    }

    [Fact]
    public async Task Editar_o_eliminar_un_id_que_no_existe_da_NoExiste()
    {
        Sembrar(3);

        Assert.Equal(EstadoDeEdicion.NoExiste, (await _banco.EditarAsync("X99", "a", "b", Tres, default)).Estado);
        Assert.Equal(EstadoDeEdicion.NoExiste, (await _banco.EliminarAsync("X99", default)).Estado);
    }

    [Fact]
    public async Task Eliminar_por_debajo_de_8_avisa_pero_guarda()
    {
        Sembrar(8);

        var r = await _banco.EliminarAsync("P08", default);

        Assert.Equal(EstadoDeEdicion.Ok, r.Estado);
        Assert.Equal(7, r.Total);
        Assert.Contains("al menos 8", r.Advertencia, StringComparison.Ordinal);
        Assert.Equal(7, (await _banco.ListarAsync(default)).Preguntas.Count);
    }

    [Fact]
    public async Task Con_8_o_mas_no_hay_advertencia()
    {
        Sembrar(9);

        var r = await _banco.EliminarAsync("P09", default);

        Assert.Null(r.Advertencia);
    }

    [Fact]
    public async Task Cada_cambio_deja_una_copia_con_lo_anterior_y_solo_quedan_las_ultimas()
    {
        _opciones.RespaldosDePreguntasAConservar = 3;
        Sembrar(8);
        var original = File.ReadAllText(Archivo);

        await _banco.CrearAsync("Posada", "Nueva", Tres, default);

        var primera = Directory.GetFiles(_opciones.CarpetaRespaldos, "preguntas-*.csv").Single();
        Assert.Equal(original, File.ReadAllText(primera));

        for (var i = 0; i < 6; i++)
        {
            await _banco.CrearAsync("Posada", "Otra " + i, Tres, default);
        }

        Assert.Equal(3, Directory.GetFiles(_opciones.CarpetaRespaldos, "preguntas-*.csv").Length);
    }

    [Fact]
    public async Task No_deja_temporales_y_el_archivo_nunca_se_ve_a_medias_bajo_concurrencia()
    {
        Sembrar(8);

        var tareas = Enumerable.Range(0, 20).Select(i => _banco.CrearAsync("Posada", "Concurrente " + i, Tres, default));
        var lecturas = Enumerable.Range(0, 20).Select(async _ => (await new FuenteDePreguntasCsv(Options.Create(_opciones), NullLogger<FuenteDePreguntasCsv>.Instance).CargarAsync(default)).Count);
        var resultados = await Task.WhenAll(tareas);
        await Task.WhenAll(lecturas);

        Assert.All(resultados, r => Assert.Equal(EstadoDeEdicion.Ok, r.Estado));
        var lista = FuenteDePreguntasCsv.Leer(File.ReadAllText(Archivo));
        Assert.Empty(lista.Errores);
        Assert.Equal(28, lista.Preguntas.Count);
        Assert.Equal(28, lista.Preguntas.Select(p => p.Id).Distinct().Count()); // ids autogenerados sin choques
        Assert.Empty(Directory.GetFiles(_carpeta, "*.tmp"));
    }

    [Fact]
    public async Task Importar_sin_aplicar_es_vista_previa_y_no_cambia_nada()
    {
        Sembrar(8);
        var antes = File.ReadAllText(Archivo);
        var csv = BancoDePreguntas.Encabezado + "\nN1,Cat,Nueva,A,3,B,2,C,1\nN2,Cat,Mala,A,3,B,3,C,1\n";

        var r = await _banco.ImportarAsync(csv, ModoDeImportacion.Combinar, aplicar: false, default);

        Assert.False(r.Aplicado);
        Assert.Equal((1, 1, 9), (r.Validas, r.Invalidas, r.TotalResultante));
        Assert.Equal(3, r.Errores.Single().Linea);
        Assert.Contains("D-08", r.Errores.Single().Mensaje, StringComparison.Ordinal);
        Assert.Equal(antes, File.ReadAllText(Archivo));
        Assert.False(Directory.Exists(_opciones.CarpetaRespaldos));
    }

    [Fact]
    public async Task Importar_combinar_reemplaza_por_id_y_agrega_las_nuevas()
    {
        Sembrar(8);
        var csv = BancoDePreguntas.Encabezado + "\np03,Cat,Reescrita,A,3,B,2,C,1\nN2,Cat,Nueva,A,3,B,2,C,1\nN3,Cat,Mala,A,3\n";

        var r = await _banco.ImportarAsync(csv, ModoDeImportacion.Combinar, aplicar: true, default);

        Assert.True(r.Aplicado);
        Assert.Equal((1, 1, 1), (r.Nuevas, r.Actualizadas, r.Invalidas));
        var lista = (await _banco.ListarAsync(default)).Preguntas;
        Assert.Equal(9, lista.Count);
        Assert.Equal("Reescrita", lista.Single(p => string.Equals(p.Id, "P03", StringComparison.OrdinalIgnoreCase)).Texto);
        Assert.Equal("N2", lista[^1].Id);
    }

    [Fact]
    public async Task Importar_reemplazar_deja_solo_lo_valido_y_avisa_si_son_menos_de_8()
    {
        Sembrar(8);
        var csv = BancoDePreguntas.Encabezado + "\nN1,Cat,Una,A,3,B,2,C,1\n";

        var r = await _banco.ImportarAsync(csv, ModoDeImportacion.Reemplazar, aplicar: true, default);

        Assert.True(r.Aplicado);
        Assert.Equal(1, r.TotalResultante);
        Assert.NotNull(r.Advertencia);
        Assert.Equal(["N1"], (await _banco.ListarAsync(default)).Preguntas.Select(p => p.Id));
        Assert.Single(Directory.GetFiles(_opciones.CarpetaRespaldos, "preguntas-*.csv"));
    }

    [Fact]
    public async Task Importar_un_archivo_sin_ninguna_valida_no_vacia_el_banco()
    {
        Sembrar(8);
        var antes = File.ReadAllText(Archivo);

        var r = await _banco.ImportarAsync("basura\nmas basura", ModoDeImportacion.Reemplazar, aplicar: true, default);

        Assert.False(r.Aplicado);
        Assert.NotNull(r.Motivo);
        Assert.Equal(antes, File.ReadAllText(Archivo));
    }

    [Fact]
    public async Task Exportar_neutraliza_formulas_sin_alterar_lo_guardado()
    {
        await _banco.CrearAsync("=CMD", "+suma", Respuestas(("@usuario", 3), ("-resta", 2), ("normal", 1)), default);
        var guardado = File.ReadAllText(Archivo);

        var csv = await _banco.ExportarAsync(default);

        Assert.Contains("'=CMD", csv, StringComparison.Ordinal);
        Assert.Contains("'+suma", csv, StringComparison.Ordinal);
        Assert.Contains("'@usuario", csv, StringComparison.Ordinal);
        Assert.Contains("'-resta", csv, StringComparison.Ordinal);
        Assert.Contains(",normal,", csv, StringComparison.Ordinal);
        Assert.Equal(guardado, File.ReadAllText(Archivo));
        Assert.Contains("=CMD", guardado, StringComparison.Ordinal);
        Assert.DoesNotContain("'=CMD", guardado, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Exportar_es_un_CSV_que_el_lector_acepta()
    {
        Sembrar(8);

        var csv = await _banco.ExportarAsync(default);

        var r = FuenteDePreguntasCsv.Leer(csv);
        Assert.Empty(r.Errores);
        Assert.Equal(8, r.Preguntas.Count);
    }

    [Fact]
    public async Task Un_archivo_con_lineas_invalidas_las_reporta_y_al_guardar_se_conserva_la_copia()
    {
        Sembrar(8);
        File.AppendAllText(Archivo, "BAD,Cat,Mala,A,3\n");

        var lista = await _banco.ListarAsync(default);
        Assert.Single(lista.Descartadas);

        await _banco.EliminarAsync("P01", default);
        var copia = Directory.GetFiles(_opciones.CarpetaRespaldos, "preguntas-*.csv").Single();
        Assert.Contains("BAD,Cat,Mala", File.ReadAllText(copia), StringComparison.Ordinal);
    }

    public void Dispose()
    {
        try
        {
            Directory.Delete(_carpeta, recursive: true);
        }
        catch (IOException)
        {
            // carpeta temporal
        }
    }
}
