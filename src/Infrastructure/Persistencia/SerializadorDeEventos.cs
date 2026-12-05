using System.Reflection;
using System.Text.Json;
using CienChamacos.Domain;

namespace CienChamacos.Infrastructure.Persistencia;

/// <summary>
/// Serialización polimórfica de <see cref="EventoJuego"/>: guarda el nombre corto del tipo y el JSON del evento.
/// Los tipos concretos se descubren por reflexión, así los eventos nuevos del motor funcionan sin tocar este código.
/// </summary>
public sealed class SerializadorDeEventos
{
    private readonly Dictionary<string, Type> _porNombre = new(StringComparer.Ordinal);

    public SerializadorDeEventos(IEnumerable<Assembly> ensamblados)
    {
        ArgumentNullException.ThrowIfNull(ensamblados);
        foreach (var tipo in ensamblados.Distinct().SelectMany(TiposCargables))
        {
            if (!tipo.IsClass || tipo.IsAbstract || !typeof(EventoJuego).IsAssignableFrom(tipo))
            {
                continue;
            }

            if (!_porNombre.TryAdd(tipo.Name, tipo) && _porNombre[tipo.Name] != tipo)
            {
                throw new InvalidOperationException(
                    $"Dos eventos se llaman {tipo.Name}: {_porNombre[tipo.Name].FullName} y {tipo.FullName}. El log guarda el nombre corto.");
            }
        }
    }

    /// <summary>Eventos definidos en el ensamblado del Domain.</summary>
    public static SerializadorDeEventos DelDominio() => new([typeof(EventoJuego).Assembly]);

    public IReadOnlyCollection<string> Tipos => _porNombre.Keys;

    public (string Tipo, string Json) Serializar(EventoJuego evento)
    {
        ArgumentNullException.ThrowIfNull(evento);
        var tipo = evento.GetType();
        if (!_porNombre.TryGetValue(tipo.Name, out var registrado) || registrado != tipo)
        {
            throw new InvalidOperationException($"El evento {tipo.FullName} no está registrado para el log.");
        }

        return (tipo.Name, JsonSerializer.Serialize(evento, tipo, JsonJuego.Opciones));
    }

    public EventoJuego Deserializar(string tipo, string json)
    {
        if (!_porNombre.TryGetValue(tipo, out var clr))
        {
            throw new InvalidOperationException($"El log tiene un evento {tipo} que este servidor no conoce.");
        }

        return (EventoJuego)(JsonSerializer.Deserialize(json, clr, JsonJuego.Opciones)
            ?? throw new InvalidOperationException($"Evento {tipo} vacío en el log."));
    }

    private static IEnumerable<Type> TiposCargables(Assembly ensamblado)
    {
        try
        {
            return ensamblado.GetTypes();
        }
        catch (ReflectionTypeLoadException ex)
        {
            return ex.Types.OfType<Type>();
        }
    }
}
