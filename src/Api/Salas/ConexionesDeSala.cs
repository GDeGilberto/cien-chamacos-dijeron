using System.Collections.Concurrent;
using CienChamacos.Domain;
using Microsoft.AspNetCore.SignalR;

namespace CienChamacos.Api.Salas;

/// <summary>R-SAL-03: las conexiones del hub abiertas con un código de sala. Al cambiar el código de un rol se cortan las
/// de ese rol: la cookie ya no vale, pero una conexión abierta no la vuelve a revisar. Vive en memoria.</summary>
internal sealed class ConexionesDeSala
{
    private readonly ConcurrentDictionary<string, (HubCallerContext Contexto, string SalaId, Rol Rol)> _conexiones = new(StringComparer.Ordinal);

    public void Registrar(HubCallerContext contexto, string salaId, Rol rol) =>
        _conexiones[contexto.ConnectionId] = (contexto, salaId, rol);

    public void Quitar(string conexionId) => _conexiones.TryRemove(conexionId, out _);

    /// <summary>Corta una conexión (la que dejó su lugar a otro celular).</summary>
    public void CortarConexion(string conexionId)
    {
        if (_conexiones.TryRemove(conexionId, out var c))
        {
            c.Contexto.Abort();
        }
    }

    /// <summary>Corta las conexiones de ese rol en esa sala; devuelve cuántas.</summary>
    public int Cortar(string salaId, Rol rol)
    {
        var cortadas = 0;
        foreach (var (id, c) in _conexiones)
        {
            if (c.SalaId == salaId && c.Rol == rol && _conexiones.TryRemove(id, out _))
            {
                c.Contexto.Abort();
                cortadas++;
            }
        }

        return cortadas;
    }
}
