using System.Collections.Concurrent;

namespace CienChamacos.Api.Sesion;

/// <summary>
/// R-SAL-14: sesiones de árbitro que dejaron de ser las titulares porque entró otro celular (o el organizador tomó el control).
/// La pantalla grande vinculada hereda la sesión del árbitro que la confirmó (R-SAL-12): si el desplazado toca «Salir», no debe
/// desvincular la tele del juego que sigue. Vive en memoria, igual que <see cref="SesionesCerradas"/>.
/// </summary>
internal sealed class SesionesDesplazadas
{
    private readonly ConcurrentDictionary<string, byte> _desplazadas = new(StringComparer.Ordinal);

    public void Agregar(string sesion) => _desplazadas[sesion] = 0;

    /// <summary>Volvió a ser titular: ya no cuenta como desplazada.</summary>
    public void Quitar(string sesion) => _desplazadas.TryRemove(sesion, out _);

    public bool Desplazada(string sesion) => _desplazadas.ContainsKey(sesion);
}
