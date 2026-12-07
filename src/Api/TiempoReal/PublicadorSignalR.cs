using System.Text.Json;
using System.Text.Json.Nodes;
using CienChamacos.Application;
using CienChamacos.Domain;
using CienChamacos.Infrastructure;
using Microsoft.AspNetCore.SignalR;

namespace CienChamacos.Api.TiempoReal;

/// <summary>
/// Proyecta el estado a la vista de cada rol y la manda solo al grupo de ese rol (ADR 0009).
/// Cada rol lleva su propio <c>seq</c>; si la vista de un rol no cambió, no se manda ni avanza su <c>seq</c>.
/// </summary>
internal sealed class PublicadorSignalR(IHubContext<HubDeJuego> hub, IProyector proyector, TimeProvider tiempo) : IPublicadorDeVistas
{
    public const string EventoVista = "Vista";
    public const string EventoAviso = "Aviso";

    private static readonly Rol[] Pantallas = [Rol.Tablero, Rol.Staff, Rol.Presentador];

    private readonly Lock _candado = new();
    private readonly Dictionary<(string Partida, Rol Rol), (SobreVista Sobre, long Version)> _ultimas = [];
    private readonly Dictionary<string, AudioVista> _audios = [];

    public static string Grupo(string partidaId, Rol rol) => $"{partidaId}:{rol}";

    public async Task PublicarAsync(string partidaId, EstadoPartida estado, CancellationToken ct)
    {
        foreach (var rol in Pantallas)
        {
            var sobre = Actualizar(partidaId, rol, estado);
            if (sobre is not null)
            {
                await hub.Clients.Group(Grupo(partidaId, rol)).SendAsync(EventoVista, sobre, ct);
            }
        }
    }

    /// <summary>D-41: el sonido del tablero vive solo aquí, en memoria; se pierde al reiniciar el servidor.</summary>
    public async Task AjustarAudioAsync(string partidaId, AudioVista audio, EstadoPartida estado, CancellationToken ct)
    {
        lock (_candado)
        {
            _audios[partidaId] = audio;
        }

        await PublicarAsync(partidaId, estado, ct);
    }

    /// <summary>
    /// Época de este proceso. Cambia en cada arranque: el <c>seq</c> de cada rol vuelve a empezar, así que la
    /// pantalla que vea otra época reinicia su contador (I2).
    /// </summary>
    public Guid Epoca { get; } = Guid.NewGuid();

    /// <summary>La última vista publicada para el rol (la que acaba de recibir su grupo), o la proyecta si aún no hay.
    /// Una partida terminada ya no se guarda en memoria: su vista se proyecta con <c>seq</c> 0 (la respuesta de Unirse siempre reemplaza).</summary>
    public SobreVista VistaActual(string partidaId, Rol rol, EstadoPartida estado)
    {
        lock (_candado)
        {
            if (_ultimas.TryGetValue((partidaId, rol), out var ultima))
            {
                return ultima.Sobre;
            }
        }

        if (estado.Terminal)
        {
            return new SobreVista(rol.ToString(), Epoca, 0, Proyectar(rol, estado));
        }

        return Actualizar(partidaId, rol, estado) ?? VistaActual(partidaId, rol, estado);
    }

    public void Olvidar(string partidaId)
    {
        lock (_candado)
        {
            foreach (var rol in Pantallas)
            {
                _ultimas.Remove((partidaId, rol));
            }

            _audios.Remove(partidaId);
        }
    }

    public async Task AvisarATodosAsync(string partidaId, Aviso aviso, CancellationToken ct)
    {
        foreach (var rol in Pantallas)
        {
            await hub.Clients.Group(Grupo(partidaId, rol)).SendAsync(EventoAviso, aviso, ct);
        }
    }

    private JsonElement Proyectar(Rol rol, EstadoPartida estado)
    {
        var ahora = tiempo.GetUtcNow();
        AudioVista? audio;
        lock (_candado)
        {
            audio = _audios.GetValueOrDefault(estado.PartidaId);
        }

        object vista = rol switch
        {
            Rol.Tablero => proyector.Tablero(estado, ahora) with { Audio = audio },
            // El staff siempre ve valores: si nunca tocó nada, los de arranque.
            Rol.Staff => proyector.Staff(estado, ahora) with { Audio = audio ?? AudioVista.Inicial },
            Rol.Presentador => proyector.Presentador(estado, ahora),
            _ => throw new ArgumentOutOfRangeException(nameof(rol), rol, "El sistema no tiene vista"),
        };
        // Se serializa con el tipo concreto: el tablero solo lleva lo que trae VistaTablero.
        return JsonSerializer.SerializeToElement(vista, vista.GetType(), JsonJuego.Opciones);
    }

    /// <summary>La vista sin <c>comun.ahoraEpochMs</c>: la hora cambia en cada proyección y no cuenta como cambio de vista.</summary>
    private static JsonNode? SinHora(JsonElement vista)
    {
        var nodo = JsonNode.Parse(vista.GetRawText());
        (nodo?["comun"] as JsonObject)?.Remove("ahoraEpochMs");
        return nodo;
    }

    /// <summary>Guarda la vista del estado si es nueva y distinta; null si no cambió o si el estado es más viejo que el ya guardado (M7).</summary>
    internal SobreVista? Actualizar(string partidaId, Rol rol, EstadoPartida estado)
    {
        var payload = Proyectar(rol, estado);

        lock (_candado)
        {
            var hay = _ultimas.TryGetValue((partidaId, rol), out var ultima);
            // M7: un estado más viejo que el ya publicado (lo leyó un Unirse antes de que el actor publicara) no
            // puede reemplazar la vista guardada ni ganar un seq mayor.
            if (hay && estado.Version < ultima.Version)
            {
                return null;
            }

            if (hay && JsonNode.DeepEquals(SinHora(ultima.Sobre.Payload), SinHora(payload)))
            {
                // Misma vista: se recuerda la versión más nueva para seguir descartando estados viejos.
                _ultimas[(partidaId, rol)] = (ultima.Sobre, estado.Version);
                return null;
            }

            var sobre = new SobreVista(rol.ToString(), Epoca, (hay ? ultima.Sobre.Seq : 0) + 1, payload);
            _ultimas[(partidaId, rol)] = (sobre, estado.Version);
            return sobre;
        }
    }
}


