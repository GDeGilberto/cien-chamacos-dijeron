using CienChamacos.Application;
using CienChamacos.Domain;
using Microsoft.Extensions.Logging;

namespace CienChamacos.Infrastructure.Relojes;

/// <summary>
/// Relojes del servidor con <see cref="TimeProvider"/> (ADR 0004). Al vencer, encola <see cref="RelojVencido"/>
/// en el actor de la partida con <see cref="Rol.Sistema"/>; el motor descarta las generaciones viejas.
/// </summary>
/// <param name="encolar">Manda el comando al actor de la partida (normalmente <see cref="IServicioDePartidas.EnviarAsync"/>).</param>
public sealed partial class ProgramadorDeRelojes(
    TimeProvider tiempo,
    Func<string, Comando, Task> encolar,
    ILogger<ProgramadorDeRelojes> logger) : IProgramadorDeRelojes, IDisposable
{
    private readonly Lock _candado = new();
    private readonly Dictionary<(string Partida, string Reloj), (ITimer Timer, int Generacion)> _relojes = [];

    /// <summary>Relojes programados ahora mismo (para pruebas y diagnóstico).</summary>
    public int Programados
    {
        get
        {
            lock (_candado)
            {
                return _relojes.Count;
            }
        }
    }

    public void Aplicar(string partidaId, IReadOnlyList<OrdenReloj> ordenes)
    {
        ArgumentNullException.ThrowIfNull(ordenes);
        var vencidos = new List<OrdenReloj>();
        lock (_candado)
        {
            foreach (var orden in ordenes)
            {
                var clave = (partidaId, orden.TimerId);
                if (_relojes.Remove(clave, out var anterior))
                {
                    anterior.Timer.Dispose();
                }

                if (orden.Vence is not { } vence)
                {
                    continue;
                }

                var espera = vence - tiempo.GetUtcNow();
                if (espera <= TimeSpan.Zero)
                {
                    vencidos.Add(orden);
                    continue;
                }

                var timer = tiempo.CreateTimer(_ => Vencer(partidaId, orden), null, espera, Timeout.InfiniteTimeSpan);
                _relojes[clave] = (timer, orden.Generacion);
            }
        }

        foreach (var orden in vencidos)
        {
            _ = EncolarAsync(partidaId, orden);
        }
    }

    public void CancelarTodos(string partidaId)
    {
        lock (_candado)
        {
            foreach (var clave in _relojes.Keys.Where(c => c.Partida == partidaId).ToList())
            {
                _relojes.Remove(clave, out var reloj);
                reloj.Timer.Dispose();
            }
        }
    }

    private void Vencer(string partidaId, OrdenReloj orden)
    {
        lock (_candado)
        {
            var clave = (partidaId, orden.TimerId);
            // Si lo reemplazaron o cancelaron mientras vencía, ya no cuenta.
            if (!_relojes.TryGetValue(clave, out var actual) || actual.Generacion != orden.Generacion)
            {
                return;
            }

            _relojes.Remove(clave);
            actual.Timer.Dispose();
        }

        _ = EncolarAsync(partidaId, orden);
    }

    private async Task EncolarAsync(string partidaId, OrdenReloj orden)
    {
        try
        {
            await encolar(partidaId, new RelojVencido(orden.TimerId, orden.Generacion)
            {
                CommandId = Guid.NewGuid(),
                Rol = Rol.Sistema,
            });
        }
#pragma warning disable CA1031 // Corre en un timer: no hay quién reciba la excepción.
        catch (Exception ex)
#pragma warning restore CA1031
        {
            LogFalla(logger, ex, orden.TimerId, partidaId);
        }
    }

    public void Dispose()
    {
        lock (_candado)
        {
            foreach (var reloj in _relojes.Values)
            {
                reloj.Timer.Dispose();
            }

            _relojes.Clear();
        }
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "No se pudo encolar el vencimiento del reloj {TimerId} de {PartidaId}")]
    private static partial void LogFalla(ILogger logger, Exception ex, string timerId, string partidaId);
}
