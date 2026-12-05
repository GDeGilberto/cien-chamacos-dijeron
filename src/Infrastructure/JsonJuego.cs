using System.Text.Json;
using System.Text.Json.Serialization;

namespace CienChamacos.Infrastructure;

/// <summary>JSON del juego (docs/06-contratos.md): camelCase y enums como texto. Se usa en el log, el hub y la API.</summary>
public static class JsonJuego
{
    public static JsonSerializerOptions Opciones { get; } = Crear();

    /// <summary>Aplica las convenciones del contrato a unas opciones existentes (por ejemplo, las de SignalR).</summary>
    public static void Configurar(JsonSerializerOptions opciones)
    {
        ArgumentNullException.ThrowIfNull(opciones);
        opciones.PropertyNamingPolicy = JsonNamingPolicy.CamelCase;
        opciones.PropertyNameCaseInsensitive = true;
        opciones.Converters.Add(new JsonStringEnumConverter());
    }

    private static JsonSerializerOptions Crear()
    {
        var opciones = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        Configurar(opciones);
        opciones.MakeReadOnly(populateMissingResolver: true);
        return opciones;
    }
}
