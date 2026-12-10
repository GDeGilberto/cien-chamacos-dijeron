using System.Text.Json;
using System.Text.RegularExpressions;

namespace CienChamacos.Infrastructure.Musica;

/// <summary>Una pista del catálogo (<c>catalogo.json</c>, D-49). Los datos de licencia y fuente viajan con la pista: son el crédito
/// que exige la licencia (ADR 0017).</summary>
public sealed record PistaDeCatalogo(
    string Id,
    string Titulo,
    string Autor,
    string Licencia,
    string UrlLicencia,
    bool RequiereAtribucion,
    string Atribucion,
    string Tematica,
    int DuracionSegundos,
    string Fuente,
    string Url,
    string Extension,
    long Bytes,
    string Sha256,
    bool VozNoVerificada,
    string Descripcion,
    bool PorDefecto);

/// <summary>
/// El catálogo de canciones, embebido en el ensamblado y validado al cargarlo: ids únicos y seguros para un nombre de archivo,
/// <c>url</c> https de un host permitido, sha256 de 64 hex y exactamente una pista por defecto.
/// </summary>
public sealed partial class CatalogoDeMusica
{
    public const string RecursoEmbebido = "CienChamacos.Infrastructure.Musica.catalogo.json";

    /// <summary>Únicos hosts de los que el servidor descarga música (SSRF, docs/08-seguridad.md).</summary>
    public static IReadOnlyList<string> HostsPermitidos { get; } = ["incompetech.com", "opengameart.org"];

    /// <summary>Extensiones con las que se guarda y se sirve una pista.</summary>
    public static IReadOnlyList<string> ExtensionesPermitidas { get; } = [".mp3", ".ogg", ".opus"];

    private static readonly JsonSerializerOptions Opciones = new(JsonSerializerDefaults.Web);

    private readonly Dictionary<string, PistaDeCatalogo> _porId;

    private CatalogoDeMusica(IReadOnlyList<PistaDeCatalogo> pistas)
    {
        Pistas = pistas;
        _porId = pistas.ToDictionary(p => p.Id, StringComparer.Ordinal);
        PorDefecto = pistas.Single(p => p.PorDefecto);
    }

    public IReadOnlyList<PistaDeCatalogo> Pistas { get; }

    public PistaDeCatalogo PorDefecto { get; }

    public PistaDeCatalogo? Buscar(string? id) => id is not null && _porId.TryGetValue(id, out var pista) ? pista : null;

    /// <summary>Carga el catálogo embebido. Lanza <see cref="InvalidDataException"/> si no es válido: el servidor no arranca.</summary>
    public static CatalogoDeMusica Cargar()
    {
        using var flujo = typeof(CatalogoDeMusica).Assembly.GetManifestResourceStream(RecursoEmbebido)
            ?? throw new InvalidDataException("Falta el catálogo de música embebido");
        using var lector = new StreamReader(flujo);
        return Parsear(lector.ReadToEnd());
    }

    public static CatalogoDeMusica Parsear(string json)
    {
        ArgumentNullException.ThrowIfNull(json);
        List<PistaDeCatalogo>? pistas;
        try
        {
            pistas = JsonSerializer.Deserialize<List<PistaDeCatalogo>>(json.TrimStart('﻿'), Opciones);
        }
        catch (JsonException e)
        {
            throw new InvalidDataException("El catálogo de música no es un JSON válido: " + e.Message, e);
        }

        if (pistas is null or { Count: 0 })
        {
            throw new InvalidDataException("El catálogo de música está vacío");
        }

        var vistos = new HashSet<string>(StringComparer.Ordinal);
        foreach (var p in pistas)
        {
            Validar(p, vistos);
        }

        if (pistas.Count(p => p.PorDefecto) != 1)
        {
            throw new InvalidDataException("El catálogo de música debe tener exactamente una pista por defecto");
        }

        return new CatalogoDeMusica(pistas);
    }

    /// <summary>¿Es un https a un host permitido? Lo usa el catálogo y cada salto de una redirección.</summary>
    public static bool EsUrlPermitida(Uri? url) =>
        url is { IsAbsoluteUri: true, Scheme: "https", HostNameType: UriHostNameType.Dns } &&
        HostsPermitidos.Contains(url.IdnHost, StringComparer.OrdinalIgnoreCase);

    private static void Validar(PistaDeCatalogo? p, HashSet<string> vistos)
    {
        if (p is null || string.IsNullOrWhiteSpace(p.Id) || !IdSeguro().IsMatch(p.Id))
        {
            throw new InvalidDataException($"Id de pista inválido: {p?.Id}");
        }

        if (!vistos.Add(p.Id))
        {
            throw new InvalidDataException($"Id de pista repetido: {p.Id}");
        }

        if (string.IsNullOrWhiteSpace(p.Titulo) || string.IsNullOrWhiteSpace(p.Autor) || string.IsNullOrWhiteSpace(p.Licencia))
        {
            throw new InvalidDataException($"La pista {p.Id} no trae título, autor y licencia");
        }

        if (!ExtensionesPermitidas.Contains(p.Extension, StringComparer.Ordinal))
        {
            throw new InvalidDataException($"La pista {p.Id} tiene una extensión no permitida: {p.Extension}");
        }

        if (!Uri.TryCreate(p.Url, UriKind.Absolute, out var url) || !EsUrlPermitida(url))
        {
            throw new InvalidDataException($"La url de la pista {p.Id} debe ser https de uno de: {string.Join(", ", HostsPermitidos)}");
        }

        if (!Sha256Hex().IsMatch(p.Sha256))
        {
            throw new InvalidDataException($"El sha256 de la pista {p.Id} no tiene 64 caracteres hexadecimales");
        }

        if (p.Bytes <= 0)
        {
            throw new InvalidDataException($"La pista {p.Id} no trae su tamaño en bytes");
        }
    }

    [GeneratedRegex("^[a-z0-9]+(-[a-z0-9]+)*$")]
    private static partial Regex IdSeguro();

    [GeneratedRegex("^[0-9a-fA-F]{64}$")]
    private static partial Regex Sha256Hex();
}
