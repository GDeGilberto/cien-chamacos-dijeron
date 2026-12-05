using System.Text.Json;
using CienChamacos.Application;
using CienChamacos.Domain;
using CienChamacos.Infrastructure;
using Microsoft.AspNetCore.SignalR;

namespace CienChamacos.Api.TiempoReal;

/// <summary>
/// Proyecta el estado a la vista de cada rol y la manda solo al grupo de ese rol (ADR 0009).
/// Cada rol lleva su propio <c>seq</c>; si la vista de un rol no cambió, no se manda ni avanza su <c>seq</c>.
/// </summary>
internal sealed class PublicadorSignalR(IHubContext<HubDeJuego> hub, IProyector proyector) : IPublicadorDeVistas
{
    public const string EventoVista = "Vista";
    public const string EventoAviso = "Aviso";

    private static readonly Rol[] Pantallas = [Rol.Tablero, Rol.Staff, Rol.Presentador];

    private readonly Lock _candado = new();
    private readonly Dictionary<(string Partida, Rol Rol), SobreVista> _ultimas = [];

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

    /// <summary>La última vista publicada para el rol (la que acaba de recibir su grupo), o la proyecta si aún no hay.</summary>
    public SobreVista VistaActual(string partidaId, Rol rol, EstadoPartida estado)
    {
        lock (_candado)
        {
            if (_ultimas.TryGetValue((partidaId, rol), out var ultima))
            {
                return ultima;
            }
        }

        return Actualizar(partidaId, rol, estado) ?? VistaActual(partidaId, rol, estado);
    }

    public async Task AvisarATodosAsync(string partidaId, Aviso aviso, CancellationToken ct)
    {
        foreach (var rol in Pantallas)
        {
            await hub.Clients.Group(Grupo(partidaId, rol)).SendAsync(EventoAviso, aviso, ct);
        }
    }

    private SobreVista? Actualizar(string partidaId, Rol rol, EstadoPartida estado)
    {
        object vista = rol switch
        {
            Rol.Tablero => proyector.Tablero(estado),
            Rol.Staff => proyector.Staff(estado),
            Rol.Presentador => proyector.Presentador(estado),
            _ => throw new ArgumentOutOfRangeException(nameof(rol), rol, "El sistema no tiene vista"),
        };
        // Se serializa con el tipo concreto: el tablero solo lleva lo que trae VistaTablero.
        var payload = JsonSerializer.SerializeToElement(vista, vista.GetType(), JsonJuego.Opciones);

        lock (_candado)
        {
            _ultimas.TryGetValue((partidaId, rol), out var ultima);
            if (ultima is not null && JsonElement.DeepEquals(ultima.Payload, payload))
            {
                return null;
            }

            var sobre = new SobreVista(rol.ToString(), (ultima?.Seq ?? 0) + 1, payload);
            _ultimas[(partidaId, rol)] = sobre;
            return sobre;
        }
    }
}
