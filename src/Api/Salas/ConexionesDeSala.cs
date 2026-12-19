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
    private readonly ConcurrentDictionary<string, (HubCallerContext Contexto, string SalaId, Rol Rol, Rol Pantalla, string? CuentaId, DateTimeOffset Desde)> _conexiones = new(StringComparer.Ordinal);

    // R-ADM-20: los espectadores (administración mirando) no son parte de la sala: no salen en DeSala ni cuentan como celulares,
    // pero se cortan con su cuenta o con la sala.
    private readonly ConcurrentDictionary<string, (HubCallerContext Contexto, string SalaId, string? CuentaId, DateTimeOffset Desde)> _espectadores = new(StringComparer.Ordinal);

    /// <summary>Anota la conexión. Si ya estaba (por ejemplo al pedir entrada y luego unirse) conserva su hora de inicio.
    /// <paramref name="pantalla"/>: con qué rol se unió al juego (la pantalla grande vinculada se corta como árbitro pero se ve como pantalla).</summary>
    public void Registrar(HubCallerContext contexto, string salaId, Rol rol, Rol? pantalla = null)
    {
        var cuentaId = contexto.User?.FindFirstValue(EndpointsDeCuentas.ClaimCuenta);
        var desde = _conexiones.TryGetValue(contexto.ConnectionId, out var previa) ? previa.Desde : tiempo.GetUtcNow();
        _conexiones[contexto.ConnectionId] = (contexto, salaId, rol, pantalla ?? rol, cuentaId, desde);
    }

    /// <summary>R-ADM-20: una conexión de espectador mirando esa sala. Si ya miraba otra, pasa a esta.</summary>
    public void RegistrarEspectador(HubCallerContext contexto, string salaId)
    {
        var cuentaId = contexto.User?.FindFirstValue(EndpointsDeCuentas.ClaimCuenta);
        var desde = _espectadores.TryGetValue(contexto.ConnectionId, out var previa) && previa.SalaId == salaId ? previa.Desde : tiempo.GetUtcNow();
        _espectadores[contexto.ConnectionId] = (contexto, salaId, cuentaId, desde);
    }

    public int EspectadoresDe(string salaId) => _espectadores.Count(e => e.Value.SalaId == salaId);

    /// <summary>Corta todo lo de una sala (se cerró): celulares, pantallas y espectadores; devuelve cuántas conexiones de sala (sin espectadores).</summary>
    public int CortarSala(string salaId)
    {
        var cortadas = 0;
        foreach (var (id, c) in _conexiones)
        {
            if (c.SalaId == salaId && _conexiones.TryRemove(id, out _))
            {
                c.Contexto.Abort();
                cortadas++;
            }
        }

        foreach (var (id, e) in _espectadores)
        {
            if (e.SalaId == salaId && _espectadores.TryRemove(id, out _))
            {
                e.Contexto.Abort();
            }
        }

        return cortadas;
    }

    /// <summary>Corta las conexiones de celulares y pantallas de una sala (no las de espectadores); <paramref name="rol"/> null: todas.</summary>
    public int Desconectar(string salaId, Rol? rol)
    {
        var cortadas = 0;
        foreach (var (id, c) in _conexiones)
        {
            if (c.SalaId == salaId && (rol is null || c.Rol == rol) && _conexiones.TryRemove(id, out _))
            {
                c.Contexto.Abort();
                cortadas++;
            }
        }

        return cortadas;
    }

    /// <summary>Las conexiones abiertas de una sala (una por celular o pantalla), de la más antigua a la más nueva.</summary>
    public IReadOnlyList<ConexionDeSala> DeSala(string salaId) =>
        [.. _conexiones.Where(c => c.Value.SalaId == salaId)
            .Select(c => new ConexionDeSala(c.Key, c.Value.Rol, c.Value.CuentaId, c.Value.Desde, c.Value.Pantalla))
            .OrderBy(c => c.Desde)];

    /// <summary>Corta solo las conexiones de espectador de esa cuenta (perdió el rol de admin); las de su propia sala no se tocan. Devuelve cuántas.</summary>
    public int CortarEspectadoresDeCuenta(string cuentaId)
    {
        var cortadas = 0;
        foreach (var (id, e) in _espectadores)
        {
            if (e.CuentaId == cuentaId && _espectadores.TryRemove(id, out _))
            {
                e.Contexto.Abort();
                cortadas++;
            }
        }

        return cortadas;
    }

    /// <summary>Corta todas las conexiones de esa cuenta (se borró o perdió un permiso), también las de espectador; devuelve cuántas.
    /// <paramref name="exceptoSala"/>: no toca las que están en esa sala (el admin que toma el control de una sala deja las demás).</summary>
    public int CortarDeCuenta(string cuentaId, string? exceptoSala = null)
    {
        var cortadas = 0;
        foreach (var (id, c) in _conexiones)
        {
            if (c.CuentaId == cuentaId && c.SalaId != exceptoSala && _conexiones.TryRemove(id, out _))
            {
                c.Contexto.Abort();
                cortadas++;
            }
        }

        foreach (var (id, e) in _espectadores)
        {
            if (e.CuentaId == cuentaId && e.SalaId != exceptoSala && _espectadores.TryRemove(id, out _))
            {
                e.Contexto.Abort();
                cortadas++;
            }
        }

        return cortadas;
    }

    public void Quitar(string conexionId)
    {
        _conexiones.TryRemove(conexionId, out _);
        _espectadores.TryRemove(conexionId, out _);
    }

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
internal sealed record ConexionDeSala(string ConexionId, Rol Rol, string? CuentaId, DateTimeOffset Desde, Rol Pantalla = Rol.Staff);
