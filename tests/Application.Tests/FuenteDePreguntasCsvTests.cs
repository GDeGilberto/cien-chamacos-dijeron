using CienChamacos.Infrastructure;
using CienChamacos.Infrastructure.Preguntas;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace CienChamacos.Application.Tests;

public class FuenteDePreguntasCsvTests
{
    private const string Encabezado = "id,categoria,pregunta,respuesta1,puntos1,respuesta2,puntos2,respuesta3,puntos3,respuesta4,puntos4,respuesta5,puntos5,respuesta6,puntos6,respuesta7,puntos7,respuesta8,puntos8\n";

    [Fact]
    public void R_PRG_01_acepta_de_3_a_8_y_numera_de_mas_a_menos_puntos()
    {
        var csv = Encabezado
            + "P1,Posada,Nombra algo que se come en una posada,Romeritos,4,Tamales,30,Buñuelos,16,Ponche,12,Pozole,10,Champurrado,8\n";

        var r = FuenteDePreguntasCsv.Leer(csv);

        Assert.Empty(r.Errores);
        var p = Assert.Single(r.Preguntas);
        Assert.Equal(["Tamales", "Buñuelos", "Ponche", "Pozole", "Champurrado", "Romeritos"], p.Respuestas.Select(x => x.Texto));
        Assert.Equal([1, 2, 3, 4, 5, 6], p.Respuestas.Select(x => x.Numero));
        Assert.Equal(30, p.Respuestas[0].Puntos);
    }

    [Fact]
    public void R_PRG_01_rechaza_preguntas_con_2_o_con_9_respuestas_indicando_la_linea()
    {
        var csv = Encabezado
            + "P1,Posada,Uno,A,30,B,20,C,10\n"
            + "P2,Posada,Dos,A,30,B,20\n"
            + "P3,Posada,Tres,A,9,B,8,C,7,D,6,E,5,F,4,G,3,H,2,I,1\n";

        var r = FuenteDePreguntasCsv.Leer(csv);

        Assert.Equal("P1", Assert.Single(r.Preguntas).Id);
        Assert.Equal([3, 4], r.Errores.Select(e => e.Linea));
        Assert.All(r.Errores, e => Assert.Contains("R-PRG-01", e.Mensaje, StringComparison.Ordinal));
    }

    [Fact]
    public void D_08_rechaza_dos_respuestas_con_los_mismos_puntos()
    {
        var r = FuenteDePreguntasCsv.Leer(Encabezado + "P1,Posada,Uno,A,30,B,20,C,20\n");

        Assert.Empty(r.Preguntas);
        Assert.Contains("D-08", Assert.Single(r.Errores).Mensaje, StringComparison.Ordinal);
    }

    [Fact]
    public void Acepta_comillas_comas_y_saltos_dentro_de_un_campo()
    {
        var r = FuenteDePreguntasCsv.Leer("P1,Posada,\"Nombra algo \"\"rico\"\", de la posada\",\"Tamales, verdes\",30,\"Ponche\ncaliente\",20,Atole,10\nP2,X,Y,A,3,B,2,C,1");

        Assert.Empty(r.Errores);
        Assert.Equal("Nombra algo \"rico\", de la posada", r.Preguntas[0].Texto);
        Assert.Equal("Tamales, verdes", r.Preguntas[0].Respuestas[0].Texto);
        Assert.Equal("Ponche\ncaliente", r.Preguntas[0].Respuestas[1].Texto);
        Assert.Equal(2, r.Preguntas.Count);
    }

    [Fact]
    public void Rechaza_ids_repetidos_y_puntos_que_no_son_enteros_positivos()
    {
        var r = FuenteDePreguntasCsv.Leer(Encabezado
            + "P1,X,Y,A,3,B,2,C,1\n"
            + "P1,X,Y,A,3,B,2,C,1\n"
            + "P2,X,Y,A,3,B,-2,C,1\n"
            + "P3,X,Y,A,3,B,,C,1\n");

        Assert.Single(r.Preguntas);
        Assert.Equal([3, 4, 5], r.Errores.Select(e => e.Linea));
    }

    [Fact]
    public async Task El_CSV_de_ejemplo_de_deploy_tiene_12_preguntas_validas()
    {
        var ruta = Path.Combine(RaizDelRepo(), "deploy", "preguntas-ejemplo.csv");
        var fuente = new FuenteDePreguntasCsv(
            Options.Create(new OpcionesDelJuego { PreguntasCsv = ruta }),
            NullLogger<FuenteDePreguntasCsv>.Instance);

        var preguntas = await fuente.CargarAsync(default);

        Assert.Equal(12, preguntas.Count);
        Assert.Empty(FuenteDePreguntasCsv.Leer(await File.ReadAllTextAsync(ruta)).Errores);
    }

    [Fact]
    public async Task Sin_archivo_no_hay_preguntas()
    {
        var fuente = new FuenteDePreguntasCsv(
            Options.Create(new OpcionesDelJuego { PreguntasCsv = Path.Combine(Path.GetTempPath(), Guid.NewGuid() + ".csv") }),
            NullLogger<FuenteDePreguntasCsv>.Instance);

        Assert.Empty(await fuente.CargarAsync(default));
    }

    internal static string RaizDelRepo()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "CienChamacos.slnx")))
        {
            dir = dir.Parent;
        }

        return dir?.FullName ?? throw new InvalidOperationException("No encontré CienChamacos.slnx");
    }
}
