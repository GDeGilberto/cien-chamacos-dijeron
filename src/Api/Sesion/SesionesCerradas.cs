using System.Collections.Concurrent;

namespace CienChamacos.Api.Sesion;

/// <summary>
/// R-SAL-12: árbitros que tocaron «Salir». Las pantallas que vincularon dejan de valer. Vive en memoria: tras un
/// reinicio se olvida, pero para entonces la tele encendida ya se enteró (pregunta cada pocos segundos).
/// </summary>
internal sealed class SesionesCerradas
{
    private readonly ConcurrentDictionary<string, byte> _cerradas = new(StringComparer.Ordinal);

    public void Cerrar(string sesion) => _cerradas[sesion] = 0;

    public bool Cerrada(string sesion) => _cerradas.ContainsKey(sesion);
}
