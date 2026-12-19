using System.Globalization;
using System.Net.Mail;
using System.Security.Claims;
using CienChamacos.Application;
using CienChamacos.Infrastructure.Persistencia;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace CienChamacos.Api.Cuentas;

/// <summary>Cuentas con correo y contraseña (ADR 0018): confirmación y recuperación con código de 6 dígitos que vence en
/// 15 minutos y permite 5 intentos. Las respuestas no dicen si un correo existe.</summary>
internal sealed partial class ServicioDeCuentas(
    UserManager<Cuenta> usuarios,
    IDbContextFactory<JuegoDbContext> fabrica,
    IProtectorDeCodigos protector,
    ICorreo correo,
    IAzar azar,
    TimeProvider tiempo,
    ILogger<ServicioDeCuentas> logger)
{
    public const string Confirmar = "confirmar";
    public const string Recuperar = "recuperar";

    /// <summary>Versión de los términos y del aviso de privacidad que se aceptan al crear la cuenta (la fecha en que se publicó el texto).
    /// Se guarda con la cuenta como la prueba de que se aceptó; si el texto cambia, se sube esta fecha.</summary>
    public const string VersionDeTerminos = "2026-12-17";
    public const string ClaimDeTerminos = "terminos";
    public const int IntentosDelCodigo = 5;
    public static readonly TimeSpan VigenciaDelCodigo = TimeSpan.FromMinutes(15);

    public bool HayCorreo => correo.Disponible;

    /// <summary>Crea la cuenta sin confirmar (o actualiza una sin confirmar) y manda el código. Quien ya tiene cuenta confirmada no recibe nada.</summary>
    public async Task<bool> RegistrarAsync(string? nombre, string? direccion, string? contrasena, string? terminos, CancellationToken ct)
    {
        nombre = nombre?.Trim();
        if (Normalizar(direccion) is not { } mail || string.IsNullOrEmpty(nombre) || nombre.Length > 60 || string.IsNullOrEmpty(contrasena) || terminos != VersionDeTerminos)
        {
            return false;
        }

        var cuenta = await usuarios.FindByEmailAsync(mail);
        if (cuenta is { EmailConfirmed: true })
        {
            return true;
        }

        if (cuenta is null)
        {
            cuenta = new Cuenta { UserName = mail, Email = mail, Nombre = nombre };
            if (!(await usuarios.CreateAsync(cuenta, contrasena)).Succeeded)
            {
                return false;
            }
        }
        else
        {
            // Nunca se confirmó: quien la pide ahora manda; se queda con la contraseña y el nombre nuevos.
            if (!await ContrasenaValidaAsync(contrasena))
            {
                return false;
            }

            cuenta.Nombre = nombre;
            if (!(await usuarios.RemovePasswordAsync(cuenta)).Succeeded || !(await usuarios.AddPasswordAsync(cuenta, contrasena)).Succeeded)
            {
                return false;
            }

            await usuarios.UpdateAsync(cuenta);
        }

        await GuardarAceptacionAsync(cuenta);
        await MandarCodigoAsync(cuenta, Confirmar, "Confirma tu correo en Cien Chamacos Dijeron", "Tu código para confirmar el correo", ct);
        return true;
    }

    /// <summary>Deja en la cuenta la versión de los términos aceptados y cuándo (un solo registro, el último).</summary>
    private async Task GuardarAceptacionAsync(Cuenta cuenta)
    {
        var anteriores = (await usuarios.GetClaimsAsync(cuenta)).Where(c => c.Type == ClaimDeTerminos).ToList();
        if (anteriores.Count > 0)
        {
            await usuarios.RemoveClaimsAsync(cuenta, anteriores);
        }

        await usuarios.AddClaimAsync(cuenta, new Claim(ClaimDeTerminos, $"{VersionDeTerminos}|{tiempo.GetUtcNow():O}"));
    }

    /// <summary>Manda otro código de confirmación si la cuenta existe y no está confirmada. Siempre parece que sí.</summary>
    public async Task ReenviarAsync(string? direccion, CancellationToken ct)
    {
        if (Normalizar(direccion) is { } mail && await usuarios.FindByEmailAsync(mail) is { EmailConfirmed: false } cuenta)
        {
            await MandarCodigoAsync(cuenta, Confirmar, "Confirma tu correo en Cien Chamacos Dijeron", "Tu código para confirmar el correo", ct);
        }
    }

    /// <summary>Confirma el correo con el código; devuelve la cuenta o null.</summary>
    public async Task<Cuenta?> ConfirmarAsync(string? direccion, string? codigo, CancellationToken ct)
    {
        if (await RevisarCodigoAsync(direccion, codigo, Confirmar, ct) is not { } cuenta)
        {
            return null;
        }

        cuenta.EmailConfirmed = true;
        await usuarios.UpdateAsync(cuenta);
        return cuenta;
    }

    /// <summary>La cuenta si el correo y la contraseña coinciden, está confirmada y no está bloqueada (5 fallos: 15 minutos).</summary>
    public async Task<Cuenta?> EntrarAsync(string? direccion, string? contrasena)
    {
        var cuenta = Normalizar(direccion) is { } mail ? await usuarios.FindByEmailAsync(mail) : null;
        if (cuenta is null || !cuenta.EmailConfirmed || string.IsNullOrEmpty(contrasena) || await usuarios.IsLockedOutAsync(cuenta))
        {
            return null;
        }

        if (!await usuarios.CheckPasswordAsync(cuenta, contrasena))
        {
            await usuarios.AccessFailedAsync(cuenta);
            return null;
        }

        await usuarios.ResetAccessFailedCountAsync(cuenta);
        return cuenta;
    }

    /// <summary>Manda el código para cambiar la contraseña si la cuenta existe y está confirmada.</summary>
    public async Task OlvideAsync(string? direccion, CancellationToken ct)
    {
        if (Normalizar(direccion) is { } mail && await usuarios.FindByEmailAsync(mail) is { EmailConfirmed: true } cuenta)
        {
            await MandarCodigoAsync(cuenta, Recuperar, "Cambia tu contraseña en Cien Chamacos Dijeron", "Tu código para cambiar la contraseña", ct);
        }
    }

    /// <summary>Cambia la contraseña con el código; cierra las sesiones abiertas. False si el código o la contraseña no sirven.</summary>
    public async Task<bool> RestablecerAsync(string? direccion, string? codigo, string? contrasena, CancellationToken ct)
    {
        // Primero la regla: una contraseña que no sirve no gasta el código ni borra la que ya había.
        if (string.IsNullOrEmpty(contrasena) || !await ContrasenaValidaAsync(contrasena)
            || await RevisarCodigoAsync(direccion, codigo, Recuperar, ct) is not { } cuenta)
        {
            return false;
        }

        if (!(await usuarios.RemovePasswordAsync(cuenta)).Succeeded || !(await usuarios.AddPasswordAsync(cuenta, contrasena)).Succeeded)
        {
            return false;
        }

        await usuarios.ResetAccessFailedCountAsync(cuenta);
        await usuarios.SetLockoutEndDateAsync(cuenta, null);
        await usuarios.UpdateSecurityStampAsync(cuenta);
        return true;
    }

    /// <summary>La regla de contraseñas (8 caracteres, una mayúscula y un número), revisada antes de tocar la cuenta: cambiarla
    /// quita la anterior y, si la nueva no sirviera, la cuenta se quedaría sin contraseña.</summary>
    private async Task<bool> ContrasenaValidaAsync(string contrasena)
    {
        var ejemplo = new Cuenta();
        foreach (var validador in usuarios.PasswordValidators)
        {
            if (!(await validador.ValidateAsync(usuarios, ejemplo, contrasena)).Succeeded)
            {
                return false;
            }
        }

        return true;
    }

    /// <summary>Si la cuenta sigue existiendo, confirmada y con el mismo sello (cambiar la contraseña lo cambia).</summary>
    public async Task<bool> VigenteAsync(string cuentaId, string sello)
    {
        var cuenta = await usuarios.FindByIdAsync(cuentaId);
        return cuenta is { EmailConfirmed: true } && cuenta.SecurityStamp == sello;
    }

    public Task<Cuenta?> PorIdAsync(string cuentaId) => usuarios.FindByIdAsync(cuentaId);

    /// <summary>El rol de administración de la cuenta, leído de la base de datos en cada llamada (R-ADM-01):
    /// una cuenta que no existe o sin confirmar no tiene ninguno.</summary>
    public async Task<RolDeCuenta> RolDeAsync(string? cuentaId)
    {
        if (string.IsNullOrEmpty(cuentaId))
        {
            return RolDeCuenta.Ninguno;
        }

        var cuenta = await usuarios.FindByIdAsync(cuentaId);
        return cuenta is { EmailConfirmed: true } ? cuenta.Rol : RolDeCuenta.Ninguno;
    }

    private async Task MandarCodigoAsync(Cuenta cuenta, string proposito, string asunto, string titulo, CancellationToken ct)
    {
        var codigo = string.Create(6, azar, static (letras, a) =>
        {
            for (var i = 0; i < letras.Length; i++)
            {
                letras[i] = (char)('0' + a.Siguiente(10));
            }
        });

        await using (var db = await fabrica.CreateDbContextAsync(ct))
        {
            await db.CodigosDeCuenta.Where(c => c.CuentaId == cuenta.Id && c.Proposito == proposito).ExecuteDeleteAsync(ct);
            db.CodigosDeCuenta.Add(new CodigoDeCuentaFila
            {
                CuentaId = cuenta.Id,
                Proposito = proposito,
                Huella = await protector.HuellaAsync(Clave(cuenta.Id, proposito, codigo), ct),
                VenceEpochMs = (tiempo.GetUtcNow() + VigenciaDelCodigo).ToUnixTimeMilliseconds(),
            });
            await db.SaveChangesAsync(ct);
        }

        try
        {
            await correo.EnviarAsync(
                cuenta.Email!,
                asunto,
                $"{titulo}: {codigo}\n\nVence en 15 minutos. Si no lo pediste tú, ignora este correo.",
                ct);
        }
#pragma warning disable CA1031 // Un fallo del proveedor no debe decir al visitante si el correo existe: se registra y ya.
        catch (Exception ex)
#pragma warning restore CA1031
        {
            LogFallaDeCorreo(logger, ex);
        }
    }

    private async Task<Cuenta?> RevisarCodigoAsync(string? direccion, string? codigo, string proposito, CancellationToken ct)
    {
        if (Normalizar(direccion) is not { } mail || codigo is not { Length: 6 } || !codigo.All(char.IsAsciiDigit)
            || await usuarios.FindByEmailAsync(mail) is not { } cuenta)
        {
            return null;
        }

        await using var db = await fabrica.CreateDbContextAsync(ct);
        var fila = await db.CodigosDeCuenta.SingleOrDefaultAsync(c => c.CuentaId == cuenta.Id && c.Proposito == proposito, ct);
        if (fila is null)
        {
            return null;
        }

        if (fila.VenceEpochMs < tiempo.GetUtcNow().ToUnixTimeMilliseconds() || fila.Intentos >= IntentosDelCodigo)
        {
            db.CodigosDeCuenta.Remove(fila);
            await db.SaveChangesAsync(ct);
            return null;
        }

        if (fila.Huella != await protector.HuellaAsync(Clave(cuenta.Id, proposito, codigo), ct))
        {
            fila.Intentos++;
            await db.SaveChangesAsync(ct);
            return null;
        }

        db.CodigosDeCuenta.Remove(fila);
        await db.SaveChangesAsync(ct);
        return cuenta;
    }

    private static string Clave(string cuentaId, string proposito, string codigo) =>
        string.Create(CultureInfo.InvariantCulture, $"cuenta:{cuentaId}:{proposito}:{codigo}");

    /// <summary>Minúsculas y sin espacios; null si no parece un correo.</summary>
    private static string? Normalizar(string? direccion)
    {
        var texto = direccion?.Trim().ToLowerInvariant();
        return texto is { Length: > 0 and <= 254 } && MailAddress.TryCreate(texto, out var m) && m.Address == texto ? texto : null;
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "No se pudo mandar el correo de la cuenta")]
    private static partial void LogFallaDeCorreo(ILogger logger, Exception ex);
}
