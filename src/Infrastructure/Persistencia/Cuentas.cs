using Microsoft.AspNetCore.Identity;

namespace CienChamacos.Infrastructure.Persistencia;

/// <summary>Quien organiza juegos (ADR 0018). Es el <c>AnfitrionId</c> de su sala.</summary>
public sealed class Cuenta : IdentityUser
{
    public string Nombre { get; set; } = "";
}

/// <summary>Código de 6 dígitos para confirmar el correo o recuperar la contraseña. Se guarda solo su huella.</summary>
public sealed class CodigoDeCuentaFila
{
    public long Id { get; set; }

    public string CuentaId { get; set; } = "";

    /// <summary><c>confirmar</c> o <c>recuperar</c>.</summary>
    public string Proposito { get; set; } = "";

    public string Huella { get; set; } = "";

    public long VenceEpochMs { get; set; }

    public int Intentos { get; set; }
}
