using Microsoft.AspNetCore.Identity;

namespace CienChamacos.Infrastructure.Persistencia;

/// <summary>Qué puede administrar una cuenta (R-ADM-01). Se lee siempre de la base de datos, nunca de la cookie.</summary>
public enum RolDeCuenta
{
    Ninguno = 0,
    Admin = 1,
    Superadmin = 2,
}

/// <summary>Quien organiza juegos (ADR 0018). Es el <c>AnfitrionId</c> de su sala.</summary>
public sealed class Cuenta : IdentityUser
{
    public string Nombre { get; set; } = "";

    public RolDeCuenta Rol { get; set; } = RolDeCuenta.Ninguno;

    /// <summary>Si la contraseña actual es temporal (la del superadmin recién creado): cuándo vence, en ms desde 1970.
    /// Mientras tenga valor, la cuenta no abre sesión: solo puede cambiarla (R-ADM-02).</summary>
    public long? TemporalVenceEpochMs { get; set; }
}

/// <summary>Código de 6 dígitos para confirmar el correo, recuperar la contraseña o cambiar el correo. Se guarda solo su huella.</summary>
public sealed class CodigoDeCuentaFila
{
    public long Id { get; set; }

    public string CuentaId { get; set; } = "";

    /// <summary><c>confirmar</c>, <c>recuperar</c> o <c>correo</c> (cambio de correo, R-ADM-13).</summary>
    public string Proposito { get; set; } = "";

    public string Huella { get; set; } = "";

    public long VenceEpochMs { get; set; }

    public int Intentos { get; set; }

    /// <summary>Solo en el propósito <c>correo</c>: la dirección nueva que el código confirma (ya normalizada). El cambio vale hasta confirmarlo.</summary>
    public string? CorreoNuevo { get; set; }
}
