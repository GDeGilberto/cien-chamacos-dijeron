using CienChamacos.Domain;

namespace CienChamacos.Application;

/// <summary>Un código de sala tal como se guarda (ADR 0018): la huella para buscarlo y el valor cifrado para volver a mostrarlo.
/// <paramref name="Version"/> sube al generar otro, para invalidar las sesiones de ese rol.</summary>
public sealed record CodigoGuardado(string Huella, string Cifrado, int Version);

public sealed record SalaGuardada(
    string Id,
    string AnfitrionId,
    string Nombre,
    CodigoGuardado Arbitro,
    CodigoGuardado Presentador,
    DateTimeOffset Creada,
    DateTimeOffset? Cerrada);

/// <summary>Lo que ve quien organiza. En código el árbitro sigue siendo <see cref="Rol.Staff"/>.</summary>
public sealed record SalaAbierta(string Id, string Nombre, string CodigoArbitro, string CodigoPresentador, int VersionArbitro = 1, int VersionPresentador = 1);

/// <summary>A qué sala y con qué rol da acceso un código.</summary>
/// <param name="DeCasa">Es la sala de casa: sus códigos dan acceso a las partidas sin sala, las del PIN (R-SAL-08).</param>
public sealed record AccesoASala(string SalaId, Rol Rol, int Version, bool DeCasa = false);

/// <summary>Lo de una sala abierta que ve la administración (R-ADM-20): nunca sus códigos. Las versiones sirven para firmar la cookie de quien toma el control.</summary>
public sealed record ResumenDeSala(string Id, string AnfitrionId, string Nombre, DateTimeOffset Creada, int VersionArbitro, int VersionPresentador);

public interface IRepositorioDeSalas
{
    Task<SalaGuardada?> PorIdAsync(string salaId, CancellationToken ct);

    Task<SalaGuardada?> AbiertaDeAsync(string anfitrionId, CancellationToken ct);

    /// <summary>La sala abierta que tiene esta huella en cualquiera de sus dos códigos.</summary>
    Task<SalaGuardada?> AbiertaPorHuellaAsync(string huella, CancellationToken ct);

    /// <summary>Todas las salas abiertas.</summary>
    Task<IReadOnlyList<SalaGuardada>> AbiertasAsync(CancellationToken ct);

    Task CrearAsync(SalaGuardada sala, CancellationToken ct);

    Task GuardarAsync(SalaGuardada sala, CancellationToken ct);
}

public interface IProtectorDeCodigos
{
    /// <summary>HMAC del código: siempre el mismo para el mismo código en este servidor.</summary>
    Task<string> HuellaAsync(string codigo, CancellationToken ct);

    string Cifrar(string codigo);

    string Descifrar(string cifrado);
}

public static class CodigoDeSala
{
    public const int Largo = 6;

    /// <summary>Sin 0 O 1 I L: se dictan en voz alta y se confunden.</summary>
    public const string Alfabeto = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

    public static string Generar(IAzar azar)
    {
        ArgumentNullException.ThrowIfNull(azar);
        return string.Create(Largo, azar, static (letras, a) =>
        {
            for (var i = 0; i < letras.Length; i++)
            {
                letras[i] = Alfabeto[a.Siguiente(Alfabeto.Length)];
            }
        });
    }

    /// <summary>Mayúsculas, sin espacios ni guiones. Null si no puede ser un código.</summary>
    public static string? Normalizar(string? escrito)
    {
        if (escrito is null)
        {
            return null;
        }

        var codigo = new string([.. escrito.Where(c => c is not (' ' or '-')).Select(char.ToUpperInvariant)]);
        return codigo.Length == Largo && codigo.All(Alfabeto.Contains) ? codigo : null;
    }
}

/// <summary>Salas: una abierta por cuenta y un código por rol (ADR 0018). Una sola instancia del servidor (ADR 0002),
/// así que un cerrojo basta para que dos peticiones no creen dos salas ni repitan un código.</summary>
public sealed class ServicioDeSalas(IRepositorioDeSalas salas, IProtectorDeCodigos protector, IAzar azar, TimeProvider tiempo) : IDisposable
{
    /// <summary>La "cuenta" de quien organiza con el PIN, mientras no haya cuentas de verdad.</summary>
    public const string Casa = "casa";

    private readonly SemaphoreSlim _turno = new(1, 1);

    /// <summary>La sala abierta de la cuenta; si no tiene, la crea (R-SAL-01).</summary>
    public async Task<SalaAbierta> AbrirAsync(string anfitrionId, string nombre, CancellationToken ct)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(anfitrionId);
        await _turno.WaitAsync(ct);
        try
        {
            var abierta = await salas.AbiertaDeAsync(anfitrionId, ct);
            if (abierta is null)
            {
                var arbitro = await CodigoLibreAsync(otra: null, version: 1, ct);
                var presentador = await CodigoLibreAsync(otra: arbitro.Huella, version: 1, ct);
                abierta = new SalaGuardada(Guid.NewGuid().ToString("N"), anfitrionId, nombre.Trim(), arbitro, presentador, tiempo.GetUtcNow(), null);
                await salas.CrearAsync(abierta, ct);
            }

            return Mostrar(abierta);
        }
        finally
        {
            _turno.Release();
        }
    }

    /// <summary>Genera otro código para un rol: el anterior y sus sesiones dejan de valer (R-SAL-03).</summary>
    public async Task<SalaAbierta?> RotarAsync(string salaId, Rol rol, CancellationToken ct)
    {
        await _turno.WaitAsync(ct);
        try
        {
            var sala = await salas.PorIdAsync(salaId, ct);
            if (sala is null or { Cerrada: not null })
            {
                return null;
            }

            sala = rol switch
            {
                Rol.Staff => sala with { Arbitro = await CodigoLibreAsync(sala.Presentador.Huella, sala.Arbitro.Version + 1, ct) },
                Rol.Presentador => sala with { Presentador = await CodigoLibreAsync(sala.Arbitro.Huella, sala.Presentador.Version + 1, ct) },
                _ => throw new ArgumentOutOfRangeException(nameof(rol), rol, "Solo el árbitro y el presentador tienen código."),
            };
            await salas.GuardarAsync(sala, ct);
            return Mostrar(sala);
        }
        finally
        {
            _turno.Release();
        }
    }

    public async Task CerrarAsync(string salaId, CancellationToken ct)
    {
        await _turno.WaitAsync(ct);
        try
        {
            if (await salas.PorIdAsync(salaId, ct) is { Cerrada: null } sala)
            {
                await salas.GuardarAsync(sala with { Cerrada = tiempo.GetUtcNow() }, ct);
            }
        }
        finally
        {
            _turno.Release();
        }
    }

    /// <summary>Las salas abiertas sin sus códigos (R-ADM-20). La de casa (PIN) no entra: no tiene dueño ni se administra.</summary>
    public async Task<IReadOnlyList<ResumenDeSala>> AbiertasAsync(CancellationToken ct) =>
        [.. (await salas.AbiertasAsync(ct)).Where(s => s.AnfitrionId != Casa).Select(Resumir)];

    /// <summary>La sala abierta con ese id, sin sus códigos; null si no existe, ya cerró o es la de casa.</summary>
    public async Task<ResumenDeSala?> AbiertaAsync(string salaId, CancellationToken ct) =>
        await salas.PorIdAsync(salaId, ct) is { Cerrada: null } sala && sala.AnfitrionId != Casa ? Resumir(sala) : null;

    private static ResumenDeSala Resumir(SalaGuardada s) => new(s.Id, s.AnfitrionId, s.Nombre, s.Creada, s.Arbitro.Version, s.Presentador.Version);

    /// <summary>A qué sala y rol lleva lo que alguien escribió; null si no existe o la sala ya cerró.</summary>
    public async Task<AccesoASala?> CanjearAsync(string? escrito, CancellationToken ct)
    {
        if (CodigoDeSala.Normalizar(escrito) is not { } codigo)
        {
            return null;
        }

        var huella = await protector.HuellaAsync(codigo, ct);
        if (await salas.AbiertaPorHuellaAsync(huella, ct) is not { } sala)
        {
            return null;
        }

        var deCasa = sala.AnfitrionId == Casa;
        return sala.Arbitro.Huella == huella
            ? new AccesoASala(sala.Id, Rol.Staff, sala.Arbitro.Version, deCasa)
            : new AccesoASala(sala.Id, Rol.Presentador, sala.Presentador.Version, deCasa);
    }

    /// <summary>Si una sesión sacada de un código sigue valiendo.</summary>
    public async Task<bool> VigenteAsync(AccesoASala acceso, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(acceso);
        var sala = await salas.PorIdAsync(acceso.SalaId, ct);
        return sala is { Cerrada: null }
            && acceso.Version == (acceso.Rol == Rol.Staff ? sala.Arbitro.Version : sala.Presentador.Version);
    }

    /// <summary>Si esta cuenta es quien organizó la sala y la sala sigue abierta. La sala de casa (PIN) no tiene dueño de cuenta.</summary>
    public async Task<bool> EsAnfitrionAsync(string salaId, string cuentaId, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(cuentaId) || cuentaId == Casa)
        {
            return false;
        }

        var sala = await salas.PorIdAsync(salaId, ct);
        return sala is { Cerrada: null } && sala.AnfitrionId == cuentaId;
    }

    public void Dispose() => _turno.Dispose();

    private async Task<CodigoGuardado> CodigoLibreAsync(string? otra, int version, CancellationToken ct)
    {
        while (true)
        {
            var codigo = CodigoDeSala.Generar(azar);
            var huella = await protector.HuellaAsync(codigo, ct);
            if (huella != otra && await salas.AbiertaPorHuellaAsync(huella, ct) is null)
            {
                return new CodigoGuardado(huella, protector.Cifrar(codigo), version);
            }
        }
    }

    private SalaAbierta Mostrar(SalaGuardada sala) =>
        new(sala.Id, sala.Nombre, protector.Descifrar(sala.Arbitro.Cifrado), protector.Descifrar(sala.Presentador.Cifrado), sala.Arbitro.Version, sala.Presentador.Version);
}
