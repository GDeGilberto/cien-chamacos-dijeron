using System.Text.Json;
using System.Text.Json.Nodes;
using CienChamacos.Domain;
using CienChamacos.Infrastructure;

namespace CienChamacos.Api.TiempoReal;

/// <summary>
/// Traduce <see cref="SobreComando"/> al record de comando por su nombre. Los tipos se descubren por reflexión
/// (todo lo que hereda de <see cref="Comando"/>), así los comandos nuevos del Domain funcionan sin tocar este código.
/// <c>commandId</c>, <c>turnoId</c> y el rol salen del sobre y de la conexión, nunca del payload.
/// </summary>
internal sealed class CatalogoDeComandos
{
    private static readonly string[] CamposDelSobre = ["commandId", "turnoId", "rol"];

    private readonly Dictionary<string, Type> _tipos = typeof(Comando).Assembly.GetTypes()
        .Where(t => t is { IsClass: true, IsAbstract: false } && typeof(Comando).IsAssignableFrom(t))
        .ToDictionary(t => t.Name, StringComparer.Ordinal);

    public IReadOnlyCollection<string> Tipos => _tipos.Keys;

    public Comando? Crear(SobreComando sobre, Rol rol, out Rechazo? rechazo)
    {
        rechazo = null;
        if (sobre.Tipo is null || !_tipos.TryGetValue(sobre.Tipo, out var tipo))
        {
            rechazo = new Rechazo(CodigoRechazo.DatosInvalidos, $"Comando desconocido: {sobre.Tipo}");
            return null;
        }

        JsonObject objeto;
        switch (sobre.Payload)
        {
            case null or { ValueKind: JsonValueKind.Null or JsonValueKind.Undefined }:
                objeto = [];
                break;
            case { ValueKind: JsonValueKind.Object } payload:
                objeto = JsonObject.Create(payload)!.DeepClone().AsObject();
                break;
            default:
                rechazo = new Rechazo(CodigoRechazo.DatosInvalidos, "El payload debe ser un objeto");
                return null;
        }

        foreach (var clave in objeto.Select(p => p.Key).Where(k => CamposDelSobre.Contains(k, StringComparer.OrdinalIgnoreCase)).ToList())
        {
            objeto.Remove(clave);
        }

        objeto["commandId"] = sobre.CommandId;
        objeto["turnoId"] = sobre.TurnoId;
        objeto["rol"] = rol.ToString();

        try
        {
            return (Comando?)objeto.Deserialize(tipo, JsonJuego.Opciones)
                ?? throw new JsonException("Comando vacío");
        }
        catch (JsonException ex)
        {
            rechazo = new Rechazo(CodigoRechazo.DatosInvalidos, $"Revisa los datos de {sobre.Tipo}: {ex.Message}");
            return null;
        }
    }
}
