using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using CienChamacos.Application;
using CienChamacos.Domain;
using Microsoft.Extensions.Options;

namespace CienChamacos.Infrastructure.Preguntas;

public enum ModoDeImportacion
{
    /// <summary>El banco queda con las preguntas válidas del archivo subido.</summary>
    Reemplazar,

    /// <summary>Las del archivo reemplazan a las que tienen el mismo id y se agregan las nuevas.</summary>
    Combinar,
}

public enum EstadoDeEdicion
{
    Ok,
    Invalida,
    NoExiste,
    BancoLleno,
}

public sealed record RespuestaEditable(string? Texto, decimal? Puntos);

public sealed record ListaDePreguntas(IReadOnlyList<Pregunta> Preguntas, IReadOnlyList<ErrorCsv> Descartadas, string? Advertencia);

public enum EstadoDeOrden
{
    Ok,

    /// <summary>La lista que mandó el cliente no es una lista de ids válida (vacía, con repetidos o con ids vacíos).</summary>
    Invalida,

    /// <summary>El banco cambió desde que el cliente lo vio: no son exactamente los mismos ids.</summary>
    Cambio,
}

public sealed record ResultadoDeOrden(EstadoDeOrden Estado, IReadOnlyList<Pregunta> Preguntas, string? Motivo, string? Advertencia);

public sealed record ResultadoDeEdicion(EstadoDeEdicion Estado, Pregunta? Pregunta, string? Motivo, int Total, string? Advertencia);

public sealed record ResultadoDeImportacion(
    ModoDeImportacion Modo,
    bool Aplicado,
    int Validas,
    int Invalidas,
    IReadOnlyList<ErrorCsv> Errores,
    int Nuevas,
    int Actualizadas,
    int TotalResultante,
    string? Advertencia,
    string? Motivo);

/// <summary>
/// Edita <c>preguntas.csv</c> (D-40): lista, agrega, edita, elimina, importa y exporta. La fuente de verdad sigue siendo el archivo;
/// la base de datos no se toca. Cada cambio se hace con el archivo bloqueado, guarda antes una copia con marca de tiempo y escribe
/// a un temporal que se renombra encima (nadie ve un archivo a medias). Las partidas en curso conservan su copia (D-34).
/// </summary>
public sealed partial class BancoDePreguntas(IOptions<OpcionesDelJuego> opciones, TimeProvider tiempo, IAzar? azar = null)
{
    public const string Encabezado = "id,categoria,pregunta,respuesta1,puntos1,respuesta2,puntos2,respuesta3,puntos3,respuesta4,puntos4,respuesta5,puntos5,respuesta6,puntos6,respuesta7,puntos7,respuesta8,puntos8";

    /// <summary>Preguntas válidas que hacen falta para empezar una partida (D-14, D-20: 4 rondas + 2 de reemplazo + 2 de desempate).</summary>
    public const int MinimoParaEmpezar = 8;

    /// <summary>Tope de preguntas en el banco; protege el archivo y la pantalla.</summary>
    public const int MaximoDePreguntas = 500;

    /// <summary>Tope del archivo que se sube a Importar.</summary>
    public const int MaximoBytesDeImportacion = 1024 * 1024;

    public const string PrefijoDeRespaldo = "preguntas-";

    private static readonly Regex IdConNumero = IdConNumeroRegex();

    public async Task<ListaDePreguntas> ListarAsync(CancellationToken ct)
    {
        await FuenteDePreguntasCsv.CerrojoDelArchivo.WaitAsync(ct);
        try
        {
            var lectura = await LeerAsync(ct);
            return new ListaDePreguntas(lectura.Preguntas, lectura.Errores, AdvertenciaDeMinimo(lectura.Preguntas.Count));
        }
        finally
        {
            FuenteDePreguntasCsv.CerrojoDelArchivo.Release();
        }
    }

    public async Task<ResultadoDeEdicion> CrearAsync(string? categoria, string? texto, IReadOnlyList<RespuestaEditable>? respuestas, CancellationToken ct)
    {
        await FuenteDePreguntasCsv.CerrojoDelArchivo.WaitAsync(ct);
        try
        {
            var actuales = (await LeerAsync(ct)).Preguntas.ToList();
            if (actuales.Count >= MaximoDePreguntas)
            {
                return new ResultadoDeEdicion(EstadoDeEdicion.BancoLleno, null, $"El banco ya tiene {MaximoDePreguntas} preguntas, el máximo", actuales.Count, null);
            }

            var id = SiguienteId(actuales.Select(p => p.Id));
            if (Armar(id, categoria, texto, respuestas, out var pregunta) is { } motivo)
            {
                return new ResultadoDeEdicion(EstadoDeEdicion.Invalida, null, motivo, actuales.Count, null);
            }

            actuales.Add(pregunta!);
            await EscribirAsync(actuales, ct);
            return new ResultadoDeEdicion(EstadoDeEdicion.Ok, pregunta, null, actuales.Count, AdvertenciaDeMinimo(actuales.Count));
        }
        finally
        {
            FuenteDePreguntasCsv.CerrojoDelArchivo.Release();
        }
    }

    public async Task<ResultadoDeEdicion> EditarAsync(string id, string? categoria, string? texto, IReadOnlyList<RespuestaEditable>? respuestas, CancellationToken ct)
    {
        await FuenteDePreguntasCsv.CerrojoDelArchivo.WaitAsync(ct);
        try
        {
            var actuales = (await LeerAsync(ct)).Preguntas.ToList();
            var indice = actuales.FindIndex(p => string.Equals(p.Id, id, StringComparison.OrdinalIgnoreCase));
            if (indice < 0)
            {
                return new ResultadoDeEdicion(EstadoDeEdicion.NoExiste, null, "No existe esa pregunta", actuales.Count, null);
            }

            if (Armar(actuales[indice].Id, categoria, texto, respuestas, out var pregunta) is { } motivo)
            {
                return new ResultadoDeEdicion(EstadoDeEdicion.Invalida, null, motivo, actuales.Count, null);
            }

            actuales[indice] = pregunta!;
            await EscribirAsync(actuales, ct);
            return new ResultadoDeEdicion(EstadoDeEdicion.Ok, pregunta, null, actuales.Count, AdvertenciaDeMinimo(actuales.Count));
        }
        finally
        {
            FuenteDePreguntasCsv.CerrojoDelArchivo.Release();
        }
    }

    public async Task<ResultadoDeEdicion> EliminarAsync(string id, CancellationToken ct)
    {
        await FuenteDePreguntasCsv.CerrojoDelArchivo.WaitAsync(ct);
        try
        {
            var actuales = (await LeerAsync(ct)).Preguntas.ToList();
            var indice = actuales.FindIndex(p => string.Equals(p.Id, id, StringComparison.OrdinalIgnoreCase));
            if (indice < 0)
            {
                return new ResultadoDeEdicion(EstadoDeEdicion.NoExiste, null, "No existe esa pregunta", actuales.Count, null);
            }

            var quitada = actuales[indice];
            actuales.RemoveAt(indice);
            await EscribirAsync(actuales, ct);
            return new ResultadoDeEdicion(EstadoDeEdicion.Ok, quitada, null, actuales.Count, AdvertenciaDeMinimo(actuales.Count));
        }
        finally
        {
            FuenteDePreguntasCsv.CerrojoDelArchivo.Release();
        }
    }

    /// <summary>
    /// D-42: guarda las preguntas en el orden que mandó el staff. Los ids deben ser exactamente los del banco (los mismos, sin
    /// repetir ni faltar); si no, no se escribe nada. Es el orden en que el juego las usa cuando la partida no es al azar (D-43).
    /// </summary>
    public async Task<ResultadoDeOrden> ReordenarAsync(IReadOnlyList<string>? ids, CancellationToken ct)
    {
        if (ids is null || ids.Count == 0 || ids.Any(string.IsNullOrWhiteSpace))
        {
            return new ResultadoDeOrden(EstadoDeOrden.Invalida, [], "Falta la lista de ids en el orden nuevo", null);
        }

        if (ids.Count != ids.Distinct(StringComparer.OrdinalIgnoreCase).Count())
        {
            return new ResultadoDeOrden(EstadoDeOrden.Invalida, [], "La lista trae ids repetidos", null);
        }

        await FuenteDePreguntasCsv.CerrojoDelArchivo.WaitAsync(ct);
        try
        {
            var actuales = (await LeerAsync(ct)).Preguntas;
            var porId = actuales.ToDictionary(p => p.Id, StringComparer.OrdinalIgnoreCase);
            if (ids.Count != porId.Count || ids.Any(id => !porId.ContainsKey(id.Trim())))
            {
                return new ResultadoDeOrden(EstadoDeOrden.Cambio, actuales, "El banco cambió: recarga la lista antes de ordenar", null);
            }

            var nuevo = ids.Select(id => porId[id.Trim()]).ToList();
            await EscribirAsync(nuevo, ct);
            return new ResultadoDeOrden(EstadoDeOrden.Ok, nuevo, null, AdvertenciaDeMinimo(nuevo.Count));
        }
        finally
        {
            FuenteDePreguntasCsv.CerrojoDelArchivo.Release();
        }
    }

    /// <summary>D-42: baraja TODO el banco al azar (Fisher-Yates) y lo guarda. Con 2 o más preguntas el orden siempre cambia.</summary>
    public async Task<ResultadoDeOrden> RevolverAsync(CancellationToken ct)
    {
        var elegido = azar ?? AzarCriptografico.Instancia;
        await FuenteDePreguntasCsv.CerrojoDelArchivo.WaitAsync(ct);
        try
        {
            var actuales = (await LeerAsync(ct)).Preguntas;
            if (actuales.Count < 2)
            {
                return new ResultadoDeOrden(EstadoDeOrden.Ok, actuales, null, AdvertenciaDeMinimo(actuales.Count));
            }

            var nuevo = Barajador.Barajar(actuales, elegido);
            for (var intento = 0; intento < 20 && nuevo.Select(p => p.Id).SequenceEqual(actuales.Select(p => p.Id)); intento++)
            {
                nuevo = Barajador.Barajar(actuales, elegido);
            }

            await EscribirAsync(nuevo, ct);
            return new ResultadoDeOrden(EstadoDeOrden.Ok, nuevo, null, AdvertenciaDeMinimo(nuevo.Count));
        }
        finally
        {
            FuenteDePreguntasCsv.CerrojoDelArchivo.Release();
        }
    }

    /// <summary>Valida el contenido con el mismo lector del servidor. Con <paramref name="aplicar"/> false solo calcula el resultado (vista previa).</summary>
    public async Task<ResultadoDeImportacion> ImportarAsync(string contenido, ModoDeImportacion modo, bool aplicar, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(contenido);
        var leido = FuenteDePreguntasCsv.Leer(contenido);
        await FuenteDePreguntasCsv.CerrojoDelArchivo.WaitAsync(ct);
        try
        {
            var actuales = (await LeerAsync(ct)).Preguntas.ToList();
            var resultado = new List<Pregunta>();
            int nuevas = 0, actualizadas = 0;
            if (modo == ModoDeImportacion.Reemplazar)
            {
                resultado.AddRange(leido.Preguntas);
                nuevas = leido.Preguntas.Count;
            }
            else
            {
                resultado.AddRange(actuales);
                foreach (var p in leido.Preguntas)
                {
                    var indice = resultado.FindIndex(x => string.Equals(x.Id, p.Id, StringComparison.OrdinalIgnoreCase));
                    if (indice >= 0)
                    {
                        resultado[indice] = p;
                        actualizadas++;
                    }
                    else
                    {
                        resultado.Add(p);
                        nuevas++;
                    }
                }
            }

            string? motivo = null;
            if (leido.Preguntas.Count == 0)
            {
                motivo = "El archivo no trae ninguna pregunta válida; no se cambió nada";
            }
            else if (resultado.Count > MaximoDePreguntas)
            {
                motivo = $"El banco quedaría con {resultado.Count} preguntas; el máximo es {MaximoDePreguntas}";
            }

            var aplicado = aplicar && motivo is null;
            if (aplicado)
            {
                await EscribirAsync(resultado, ct);
            }

            return new ResultadoDeImportacion(
                modo, aplicado, leido.Preguntas.Count, leido.Errores.Count, leido.Errores, nuevas, actualizadas, resultado.Count,
                AdvertenciaDeMinimo(resultado.Count), motivo);
        }
        finally
        {
            FuenteDePreguntasCsv.CerrojoDelArchivo.Release();
        }
    }

    /// <summary>El CSV guardado, con las celdas que empiezan con = + - @ neutralizadas contra fórmulas de Excel (lo guardado no cambia).</summary>
    public async Task<string> ExportarAsync(CancellationToken ct)
    {
        var lista = await ListarAsync(ct);
        return Serializar(lista.Preguntas, neutralizar: true);
    }

    /// <summary>Antepone una comilla simple a lo que Excel o Calc tomarían por fórmula.</summary>
    public static string NeutralizarFormula(string texto) =>
        texto.Length > 0 && texto[0] is '=' or '+' or '-' or '@' or '\t' or '\r' ? "'" + texto : texto;

    public static string Serializar(IEnumerable<Pregunta> preguntas, bool neutralizar = false)
    {
        string Celda(string valor) => Escapar(neutralizar ? NeutralizarFormula(valor) : valor);
        var sb = new StringBuilder(Encabezado).Append('\n');
        foreach (var p in preguntas)
        {
            sb.Append(Celda(p.Id)).Append(',').Append(Celda(p.Categoria)).Append(',').Append(Celda(p.Texto));
            for (var i = 0; i < FuenteDePreguntasCsv.MaximoRespuestas; i++)
            {
                if (i < p.Respuestas.Count)
                {
                    sb.Append(',').Append(Celda(p.Respuestas[i].Texto)).Append(',').Append(p.Respuestas[i].Puntos.ToString(CultureInfo.InvariantCulture));
                }
                else
                {
                    sb.Append(",,");
                }
            }

            sb.Append('\n');
        }

        return sb.ToString();
    }

    /// <summary>Siguiente id libre con el prefijo que ya usan los ids (P01, P02... P09, P10); sin ids previos, P01.</summary>
    public static string SiguienteId(IEnumerable<string> existentes)
    {
        var lista = existentes.ToList();
        var numerados = lista
            .Select(id => IdConNumero.Match(id))
            .Where(m => m.Success)
            .Select(m => (Prefijo: m.Groups["p"].Value, Numero: long.Parse(m.Groups["n"].Value, CultureInfo.InvariantCulture), Ancho: m.Groups["n"].Length))
            .ToList();
        var prefijo = numerados.Count == 0
            ? "P"
            : numerados.GroupBy(x => x.Prefijo).OrderByDescending(g => g.Count()).First().Key;
        var delPrefijo = numerados.Where(x => x.Prefijo == prefijo).ToList();
        var ancho = delPrefijo.Count == 0 ? 2 : delPrefijo.Max(x => x.Ancho);
        var siguiente = delPrefijo.Count == 0 ? 1 : delPrefijo.Max(x => x.Numero) + 1;
        var usados = new HashSet<string>(lista, StringComparer.OrdinalIgnoreCase);
        while (true)
        {
            var id = prefijo + siguiente.ToString(CultureInfo.InvariantCulture).PadLeft(ancho, '0');
            if (!usados.Contains(id))
            {
                return id;
            }

            siguiente++;
        }
    }

    private static string? AdvertenciaDeMinimo(int total) =>
        total >= MinimoParaEmpezar
            ? null
            : $"Hay {total} preguntas válidas; para empezar una partida hacen falta al menos {MinimoParaEmpezar} (D-14)";

    /// <summary>Arma los campos como columnas del CSV y los pasa por la misma validación del lector.</summary>
    private static string? Armar(string id, string? categoria, string? texto, IReadOnlyList<RespuestaEditable>? respuestas, out Pregunta? pregunta)
    {
        var campos = new List<string> { id, categoria ?? "", texto ?? "" };
        foreach (var r in respuestas ?? [])
        {
            campos.Add(r?.Texto ?? "");
            campos.Add(r?.Puntos is { } p ? p.ToString(CultureInfo.InvariantCulture) : "");
        }

        return FuenteDePreguntasCsv.Validar(campos, out pregunta);
    }

    private async Task<ResultadoCsv> LeerAsync(CancellationToken ct)
    {
        var ruta = opciones.Value.PreguntasCsv;
        return File.Exists(ruta)
            ? FuenteDePreguntasCsv.Leer(await File.ReadAllTextAsync(ruta, Encoding.UTF8, ct))
            : new ResultadoCsv([], []);
    }

    /// <summary>Llamar con el cerrojo tomado. Copia de respaldo, temporal en la misma carpeta y renombre.</summary>
    private async Task EscribirAsync(IReadOnlyList<Pregunta> preguntas, CancellationToken ct)
    {
        var ruta = Path.GetFullPath(opciones.Value.PreguntasCsv);
        var carpeta = Path.GetDirectoryName(ruta)!;
        Directory.CreateDirectory(carpeta);
        if (File.Exists(ruta))
        {
            Respaldar(ruta);
        }

        var temporal = Path.Combine(carpeta, $"{Path.GetFileName(ruta)}.{Guid.NewGuid():N}.tmp");
        try
        {
            await File.WriteAllTextAsync(temporal, Serializar(preguntas), new UTF8Encoding(false), ct);
            File.Move(temporal, ruta, overwrite: true);
        }
        finally
        {
            if (File.Exists(temporal))
            {
                File.Delete(temporal);
            }
        }
    }

    private void Respaldar(string ruta)
    {
        var carpeta = Path.GetFullPath(opciones.Value.CarpetaRespaldos);
        Directory.CreateDirectory(carpeta);
        var marca = tiempo.GetUtcNow().ToString("yyyyMMdd-HHmmss-fff", CultureInfo.InvariantCulture);
        for (var n = 0; ; n++)
        {
            var destino = Path.Combine(carpeta, string.Create(CultureInfo.InvariantCulture, $"{PrefijoDeRespaldo}{marca}-{n:D2}.csv"));
            if (!File.Exists(destino))
            {
                File.Copy(ruta, destino);
                break;
            }
        }

        var sobrantes = Directory.GetFiles(carpeta, PrefijoDeRespaldo + "*.csv")
            .OrderDescending(StringComparer.Ordinal)
            .Skip(Math.Max(1, opciones.Value.RespaldosDePreguntasAConservar));
        foreach (var viejo in sobrantes)
        {
            File.Delete(viejo);
        }
    }

    private static string Escapar(string valor) =>
        valor.IndexOfAny([',', '"', '\n', '\r']) >= 0 || valor != valor.Trim()
            ? "\"" + valor.Replace("\"", "\"\"", StringComparison.Ordinal) + "\""
            : valor;

    [GeneratedRegex(@"^(?<p>\D*)(?<n>\d{1,15})$")]
    private static partial Regex IdConNumeroRegex();
}
