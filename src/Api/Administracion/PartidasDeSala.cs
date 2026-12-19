using CienChamacos.Application;
using CienChamacos.Domain;

namespace CienChamacos.Api.Administracion;

/// <summary>Terminar las partidas en curso de una sala, con el mismo comando que usan «terminar partida», «cerrar sala» y «eliminar cuenta».</summary>
internal static class PartidasDeSala
{
    /// <summary>Manda <c>TerminarPartida</c> a cada partida activa de la sala. <c>Total</c> son las que había; <c>Terminadas</c>, las que lo aceptaron.</summary>
    public static async Task<(int Total, int Terminadas)> TerminarActivasAsync(string salaId, ILogDeEventos log, IServicioDePartidas partidas, CancellationToken ct)
    {
        var total = 0;
        var terminadas = 0;
        foreach (var partidaId in await log.PartidasActivasDeAsync(salaId, ct))
        {
            total++;
            var r = await partidas.EnviarAsync(partidaId, new TerminarPartida { CommandId = Guid.NewGuid(), Rol = Rol.Sistema }, ct);
            if (r.Aceptado)
            {
                terminadas++;
            }
        }

        return (total, terminadas);
    }
}
