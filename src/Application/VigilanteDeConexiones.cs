using CienChamacos.Domain;
using Microsoft.Extensions.Logging;

namespace CienChamacos.Application;

/// <summary>
/// Pausa automática (R-PAU-04, Navidad): si una partida se queda sin ninguna conexión de staff más que la gracia
/// (10 s, D-12), encola <see cref="Pausar"/> con <see cref="Rol.Sistema"/>. El motor decide si aplica
/// y debe registrarla como <see cref="TipoPausa.Sistema"/>. Si el staff vuelve antes, no pasa nada.
/// </summary>
public sealed partial class VigilanteDeConexiones(
    IServicioDePartidas servicio,
    TimeProvider tiempo,
    ILogger<VigilanteDeConexiones> logger) : IDisposable
{
    public static readonly TimeSpan GraciaPorDefecto = TimeSpan.FromSeconds(10);

    private readonly Lock _candado = new();
    private readonly Dictionary<string, HashSet<string>> _staffPorPartida = new(StringComparer.Ordinal);
    private readonly Dictionary<string, string> _partidaDeConexion = new(StringComparer.Ordinal);
    private readonly Dictionary<string, ITimer> _gracias = new(StringComparer.Ordinal);

    public TimeSpan Gracia { get; init; } = GraciaPorDefecto;

    /// <summary>¿Queda alguna conexión de staff en la partida? (R-SAL-12)</summary>
    public bool HayStaff(string partidaId)
    {
        lock (_candado)
        {
            return _staffPorPartida.ContainsKey(partidaId);
        }
    }

    public void StaffConectado(string partidaId, string conexionId)
    {
        lock (_candado)
        {
            Quitar(conexionId);
            if (!_staffPorPartida.TryGetValue(partidaId, out var conexiones))
            {
                conexiones = new HashSet<string>(StringComparer.Ordinal);
                _staffPorPartida[partidaId] = conexiones;
            }

            conexiones.Add(conexionId);
            _partidaDeConexion[conexionId] = partidaId;
            if (_gracias.Remove(partidaId, out var gracia))
            {
                gracia.Dispose();
            }
        }
    }

    /// <summary>Una conexión se cerró o dejó de ser staff de su partida.</summary>
    public void ConexionCerrada(string conexionId)
    {
        lock (_candado)
        {
            Quitar(conexionId);
        }
    }

    private void Quitar(string conexionId)
    {
        if (!_partidaDeConexion.Remove(conexionId, out var partidaId))
        {
            return;
        }

        var conexiones = _staffPorPartida[partidaId];
        conexiones.Remove(conexionId);
        if (conexiones.Count > 0 || _gracias.ContainsKey(partidaId))
        {
            return;
        }

        _staffPorPartida.Remove(partidaId);
        _gracias[partidaId] = tiempo.CreateTimer(
            _ => _ = GraciaVencidaAsync(partidaId),
            null,
            Gracia,
            Timeout.InfiniteTimeSpan);
    }

    private async Task GraciaVencidaAsync(string partidaId)
    {
        lock (_candado)
        {
            if (_staffPorPartida.ContainsKey(partidaId) || !_gracias.Remove(partidaId, out var gracia))
            {
                return;
            }

            gracia.Dispose();
        }

        try
        {
            var estado = await servicio.EstadoAsync(partidaId, CancellationToken.None);
            if (estado is null || estado.Terminal || estado.Pausa is not null || estado.Fase == Fase.Preparando)
            {
                return;
            }

            var resultado = await servicio.EnviarAsync(
                partidaId,
                new Pausar { CommandId = Guid.NewGuid(), Rol = Rol.Sistema },
                CancellationToken.None);
            LogPausaAutomatica(logger, partidaId, resultado.Aceptado);
        }
#pragma warning disable CA1031 // Corre en un timer: no hay quién reciba la excepción.
        catch (Exception ex)
#pragma warning restore CA1031
        {
            LogFallaPausa(logger, ex, partidaId);
        }
    }

    public void Dispose()
    {
        lock (_candado)
        {
            foreach (var gracia in _gracias.Values)
            {
                gracia.Dispose();
            }

            _gracias.Clear();
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Staff sin conexión en {PartidaId}: pausa automática (aceptada: {Aceptada})")]
    private static partial void LogPausaAutomatica(ILogger logger, string partidaId, bool aceptada);

    [LoggerMessage(Level = LogLevel.Error, Message = "No se pudo pausar automáticamente la partida {PartidaId}")]
    private static partial void LogFallaPausa(ILogger logger, Exception ex, string partidaId);
}
