using System.Collections.Concurrent;
using System.Security.Claims;
using CienChamacos.Api.Cuentas;
using CienChamacos.Domain;
using Microsoft.AspNetCore.SignalR;

namespace CienChamacos.Api.Salas;

/// <summary>R-SAL-03: las conexiones del hub abiertas con un código de sala. Al cambiar el código de un rol se cortan las
/// de ese rol: la cookie ya no vale, pero una conexión abierta no la vuelve a revisar. Cada conexión recuerda de qué cuenta es
/// (si entró con una) y desde cuándo, para que la administración pueda listarlas y cortar las de una cuenta (R-ADM-05). Vive en memoria.</summary>
internal sealed class ConexionesDeSala(TimeProvider tiempo)
{
    private readonly ConcurrentDictionary<string, (HubCallerContext Contexto, string SalaId, Rol Rol, string? CuentaId, DateTimeOffset Desde)> _conexiones = new(StringComparer.Ordinal);

    /// <summary>Anota la conexión. Si ya estaba (por ejemplo al pedir entrada y luego unirse) conserva su hora de inicio.</summary>
    public void Registrar(HubCallerContext contexto, string salaId, Rol rol)
    {
        var cuentaId = contexto.User?.FindFirstValue(EndpointsDeCuentas.ClaimCuenta);
        var desde = _conexiones.TryGetValue(contexto.ConnectionId, out var previa) ? previa.Desde : tiempo.GetUtcNow();
        _conexiones[contexto.ConnectionId] = (contexto, salaId, rol, cuentaId, desde);
    }

    /// <summary>Las conexiones abiertas de una sala (una por celular o pantalla), de la más antigua a la más nueva.</summary>
    public IReadOnlyList<ConexionDeSala> DeSala(string salaId) =>
        [.. _conexiones.Where(c => c.Value.SalaId == salaId)
            .Select(c => new ConexionDeSala(c.Key, c.Value.Rol, c.Value.CuentaId, c.Value.Desde))
            .OrderBy(c => c.Desde)];

    /// <summary>Corta todas las conexiones de esa cuenta (se borró o perdió un permiso); devuelve cuántas.</summary>
    public int CortarDeCuenta(string cuentaId)
    {
        var cortadas = 0;
        foreach (var (id, c) in _conexiones)
        {
            if (c.CuentaId == cuentaId && _conexiones.TryRemove(id, out _))
            {
                c.Contexto.Abort();
                cortadas++;
            }
        }

        return cortadas;
    }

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

/// <summary>Una conexión abierta de una sala: qué rol ocupa, de qué cuenta es (null si entró con un código) y desde cuándo.</summary>
internal sealed record ConexionDeSala(string ConexionId, Rol Rol, string? CuentaId, DateTimeOffset Desde);
