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
    public const string CambiarCorreo = "correo";

    /// <summary>Versión de los términos y del aviso de privacidad que se aceptan al crear la cuenta (la fecha en que se publicó el texto).
    /// Se guarda con la cuenta como la prueba de que se aceptó; si el texto cambia, se sube esta fecha.</summary>
    public const string VersionDeTerminos = "2026-12-17";
    public const string ClaimDeTerminos = "terminos";
    public const int IntentosDelCodigo = 5;
    public static readonly TimeSpan VigenciaDelCodigo = TimeSpan.FromMinutes(15);
    public static readonly TimeSpan VigenciaDeLaTemporal = TimeSpan.FromHours(24);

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
            cuenta = new Cuenta { UserName = mail, Email = mail, Nombre = nombre, UltimoAccesoEpochMs = tiempo.GetUtcNow().ToUnixTimeMilliseconds() };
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
            cuenta.UltimoAccesoEpochMs = tiempo.GetUtcNow().ToUnixTimeMilliseconds(); // la ventana para confirmar (RetencionSinConfirmarHoras) vuelve a empezar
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

        if (cuenta.TemporalVenceEpochMs is { } vence && vence < tiempo.GetUtcNow().ToUnixTimeMilliseconds())
        {
            return null; // La contraseña temporal caducó: hay que pedir otra (R-ADM-02).
        }

        await usuarios.ResetAccessFailedCountAsync(cuenta);
        return cuenta;
    }

    /// <summary>Cambia la contraseña temporal por una propia y devuelve la cuenta lista para abrir sesión. Null si el correo, la
    /// temporal (vigente) o la contraseña nueva no sirven; una nueva igual a la temporal tampoco sirve.</summary>
    public async Task<Cuenta?> CambiarTemporalAsync(string? direccion, string? temporal, string? nueva)
    {
        if (string.IsNullOrEmpty(nueva) || nueva == temporal || !await ContrasenaValidaAsync(nueva)
            || await EntrarAsync(direccion, temporal) is not { TemporalVenceEpochMs: not null } cuenta)
        {
            return null;
        }

        if (!(await usuarios.ChangePasswordAsync(cuenta, temporal!, nueva)).Succeeded)
        {
            return null;
        }

        cuenta.TemporalVenceEpochMs = null;
        await usuarios.UpdateAsync(cuenta);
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
        cuenta.TemporalVenceEpochMs = null;
        await usuarios.UpdateAsync(cuenta);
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

    /// <summary>R-ADM-21: ¿esta es la contraseña actual de la cuenta? Para confirmar acciones destructivas. Un fallo cuenta como intento
    /// fallido (5 seguidos bloquean 15 minutos, igual que al entrar) y una cuenta bloqueada no confirma nada.</summary>
    public async Task<bool> ContrasenaActualAsync(string? cuentaId, string? contrasena)
    {
        if (string.IsNullOrEmpty(cuentaId) || string.IsNullOrEmpty(contrasena) || await usuarios.FindByIdAsync(cuentaId) is not { EmailConfirmed: true } cuenta
            || await usuarios.IsLockedOutAsync(cuenta))
        {
            return false;
        }

        if (!await usuarios.CheckPasswordAsync(cuenta, contrasena))
        {
            await usuarios.AccessFailedAsync(cuenta);
            return false;
        }

        await usuarios.ResetAccessFailedCountAsync(cuenta);
        return true;
    }

    /// <summary>Lo que pasó con el superadmin al arrancar (R-ADM-02).</summary>
    public enum ResultadoDelSuperadmin
    {
        SinCorreo,
        CorreoInvalido,
        YaExiste,
        Promovida,
        Creada,
        ProveedorNoDisponible,
        FallaDelCorreo,
        Fallo,
    }

    /// <summary>Al arrancar: si todavía no hay superadmin, lo hace de la cuenta con ese correo. Una cuenta confirmada solo recibe el rol
    /// (sin correo). Si no existe, o nunca se confirmó, se deja con una contraseña temporal de 24 horas que se manda a ese correo; si el
    /// correo no sale, se deshace todo para reintentar en el próximo arranque. Reiniciar el servidor no repite nada.</summary>
    public async Task<ResultadoDelSuperadmin> AsegurarSuperadminAsync(string? direccion, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(direccion))
        {
            return ResultadoDelSuperadmin.SinCorreo;
        }

        if (Normalizar(direccion) is not { } mail)
        {
            return ResultadoDelSuperadmin.CorreoInvalido;
        }

        await using (var db = await fabrica.CreateDbContextAsync(ct))
        {
            if (await db.Users.AnyAsync(u => u.Rol == RolDeCuenta.Superadmin, ct))
            {
                return ResultadoDelSuperadmin.YaExiste;
            }
        }

        try
        {
            var cuenta = await usuarios.FindByEmailAsync(mail);
            if (cuenta is { EmailConfirmed: true })
            {
                cuenta.Rol = RolDeCuenta.Superadmin;
                return (await usuarios.UpdateAsync(cuenta)).Succeeded ? ResultadoDelSuperadmin.Promovida : ResultadoDelSuperadmin.Fallo;
            }

            if (!correo.Disponible)
            {
                return ResultadoDelSuperadmin.ProveedorNoDisponible;
            }

            var temporal = GenerarTemporal();
            var vence = (tiempo.GetUtcNow() + VigenciaDeLaTemporal).ToUnixTimeMilliseconds();
            var nueva = cuenta is null;
            if (nueva)
            {
                cuenta = new Cuenta { UserName = mail, Email = mail, Nombre = "Superadmin", EmailConfirmed = true, Rol = RolDeCuenta.Superadmin, TemporalVenceEpochMs = vence };
                if (!(await usuarios.CreateAsync(cuenta, temporal)).Succeeded)
                {
                    return ResultadoDelSuperadmin.Fallo;
                }
            }
            else
            {
                // Nunca se confirmó: el correo es del operador, que ya demostró que lo controla al configurarlo.
                cuenta!.Nombre = "Superadmin";
                cuenta.EmailConfirmed = true;
                cuenta.Rol = RolDeCuenta.Superadmin;
                cuenta.TemporalVenceEpochMs = vence;
                if (!(await usuarios.RemovePasswordAsync(cuenta)).Succeeded || !(await usuarios.AddPasswordAsync(cuenta, temporal)).Succeeded
                    || !(await usuarios.UpdateAsync(cuenta)).Succeeded)
                {
                    return ResultadoDelSuperadmin.Fallo;
                }

                await usuarios.UpdateSecurityStampAsync(cuenta);
            }

            try
            {
                await correo.EnviarAsync(
                    mail,
                    "Tu cuenta de administración en Cien Chamacos Dijeron",
                    $"Se creó tu cuenta de superadmin.\n\nContraseña temporal: {temporal}\n\nEntra con este correo y esa contraseña; el juego te pedirá elegir una propia. La temporal vence en 24 horas.",
                    PlantillaDeCorreo.Armar(
                        "Se creó tu cuenta de superadmin",
                        ["Esta es tu contraseña temporal. Entra con este correo y esa contraseña; el juego te pedirá elegir una propia. La temporal vence en 24 horas."],
                        temporal),
                    ct);
            }
#pragma warning disable CA1031 // Cualquier falla del proveedor se deshace igual: sin correo nadie sabría la contraseña.
            catch (Exception ex)
#pragma warning restore CA1031
            {
                LogFallaDeCorreo(logger, ex);
                if (nueva)
                {
                    await usuarios.DeleteAsync(cuenta);
                }
                else
                {
                    cuenta.EmailConfirmed = false;
                    cuenta.Rol = RolDeCuenta.Ninguno;
                    cuenta.TemporalVenceEpochMs = null;
                    await usuarios.UpdateAsync(cuenta);
                }

                return ResultadoDelSuperadmin.FallaDelCorreo;
            }

            return ResultadoDelSuperadmin.Creada;
        }
        catch (DbUpdateException)
        {
            // Otro arranque a la vez ganó el índice único del superadmin: ya existe.
            return ResultadoDelSuperadmin.YaExiste;
        }
    }

    /// <summary>16 caracteres sin los que se confunden (0, O, 1, l, I), con mayúscula y número para cumplir las reglas.</summary>
    private string GenerarTemporal()
    {
        const string mayusculas = "ABCDEFGHJKLMNPQRSTUVWXYZ";
        const string todos = mayusculas + "abcdefghijkmnopqrstuvwxyz" + "23456789";
        var letras = new char[16];
        letras[0] = mayusculas[azar.Siguiente(mayusculas.Length)];
        letras[1] = (char)('2' + azar.Siguiente(8));
        for (var i = 2; i < letras.Length; i++)
        {
            letras[i] = todos[azar.Siguiente(todos.Length)];
        }

        for (var i = letras.Length - 1; i > 0; i--)
        {
            var j = azar.Siguiente(i + 1);
            (letras[i], letras[j]) = (letras[j], letras[i]);
        }

        return new string(letras);
    }

    /// <summary>Si esta es la contraseña actual de la cuenta (para las acciones sensibles). No bloquea la cuenta: los intentos los limita quien llama.</summary>
    public async Task<bool> ContrasenaEsDeAsync(Cuenta cuenta, string? contrasena) =>
        !string.IsNullOrEmpty(contrasena) && await usuarios.CheckPasswordAsync(cuenta, contrasena);

    /// <summary>Cambia el nombre (1 a 60 caracteres). False si no sirve.</summary>
    public async Task<bool> CambiarNombreAsync(Cuenta cuenta, string? nombre)
    {
        nombre = nombre?.Trim();
        if (string.IsNullOrEmpty(nombre) || nombre.Length > 60)
        {
            return false;
        }

        cuenta.Nombre = nombre;
        return (await usuarios.UpdateAsync(cuenta)).Succeeded;
    }

    /// <summary>Cambia la contraseña conocida la actual. Cierra las demás sesiones (cambia el sello). False si la nueva no cumple las reglas
    /// (8 o más, una mayúscula y un número) o es igual a la actual; la contraseña anterior no se toca si no sirve la nueva.</summary>
    public async Task<bool> CambiarContrasenaAsync(Cuenta cuenta, string? actual, string? nueva)
    {
        if (string.IsNullOrEmpty(actual) || string.IsNullOrEmpty(nueva) || nueva == actual || !await ContrasenaValidaAsync(nueva))
        {
            return false;
        }

        return (await usuarios.ChangePasswordAsync(cuenta, actual, nueva)).Succeeded;
    }

    public enum ResultadoDelCorreo
    {
        Ok,
        Invalido,
        EnUso,
        CodigoMalo,
        NoEnviado,
    }

    /// <summary>Manda un código de 6 dígitos al correo NUEVO y lo guarda junto con él; el cambio vale al confirmarlo (R-ADM-13).
    /// <c>EnUso</c> si otra cuenta ya tiene esa dirección (quien llama decide si lo dice); <c>Invalido</c> si no parece un correo o es el mismo.</summary>
    public async Task<ResultadoDelCorreo> PedirCambioDeCorreoAsync(Cuenta cuenta, string? nuevo, CancellationToken ct)
    {
        if (!correo.Disponible)
        {
            return ResultadoDelCorreo.NoEnviado;
        }

        if (Normalizar(nuevo) is not { } mail || mail == cuenta.Email?.ToLowerInvariant())
        {
            return ResultadoDelCorreo.Invalido;
        }

        if (await usuarios.FindByEmailAsync(mail) is not null)
        {
            return ResultadoDelCorreo.EnUso;
        }

        await MandarCodigoAsync(cuenta, CambiarCorreo, "Confirma tu nuevo correo en Cien Chamacos Dijeron", "Tu código para confirmar el nuevo correo", ct, destino: mail, correoNuevo: mail);
        return ResultadoDelCorreo.Ok;
    }

    /// <summary>Con el código que llegó al correo nuevo, cambia el correo de la cuenta. Devuelve el correo que quedó.</summary>
    public async Task<(ResultadoDelCorreo Resultado, string? Correo)> ConfirmarCambioDeCorreoAsync(Cuenta cuenta, string? codigo, CancellationToken ct)
    {
        if (await RevisarCodigoDeAsync(cuenta, codigo, CambiarCorreo, ct) is not { CorreoNuevo: { } mail })
        {
            return (ResultadoDelCorreo.CodigoMalo, null);
        }

        if (await usuarios.FindByEmailAsync(mail) is not null)
        {
            return (ResultadoDelCorreo.EnUso, null);
        }

        // Se escribe directo (no con SetEmailAsync, que además cierra las sesiones): el código llegó a la dirección nueva, así que queda confirmada.
        var correoAnterior = cuenta.Email;
        var userNameAnterior = cuenta.UserName;
        cuenta.Email = mail;
        cuenta.UserName = mail;
        cuenta.EmailConfirmed = true;
        if (!(await usuarios.UpdateAsync(cuenta)).Succeeded)
        {
            cuenta.Email = correoAnterior;
            cuenta.UserName = userNameAnterior;
            return (ResultadoDelCorreo.EnUso, null);
        }

        // Los códigos que ya habían salido (p. ej. uno de recuperar contraseña mandado al correo anterior) no valen para la cuenta con su correo nuevo.
        await using (var db = await fabrica.CreateDbContextAsync(ct))
        {
            await db.CodigosDeCuenta.Where(c => c.CuentaId == cuenta.Id).ExecuteDeleteAsync(ct);
        }

        return (ResultadoDelCorreo.Ok, mail);
    }

    /// <summary>Cierra todas las sesiones de la cuenta (cambia el sello).</summary>
    public Task CerrarSesionesAsync(Cuenta cuenta) => usuarios.UpdateSecurityStampAsync(cuenta);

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

    private async Task MandarCodigoAsync(Cuenta cuenta, string proposito, string asunto, string titulo, CancellationToken ct, string? destino = null, string? correoNuevo = null)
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
                CorreoNuevo = correoNuevo,
            });
            await db.SaveChangesAsync(ct);
        }

        try
        {
            await correo.EnviarAsync(
                destino ?? cuenta.Email!,
                asunto,
                $"{titulo}: {codigo}\n\nVence en 15 minutos. Si no lo pediste tú, ignora este correo.",
                PlantillaDeCorreo.Armar(titulo, ["Vence en 15 minutos. Si no lo pediste tú, ignora este correo."], codigo),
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
        if (Normalizar(direccion) is not { } mail || await usuarios.FindByEmailAsync(mail) is not { } cuenta)
        {
            return null;
        }

        return await RevisarCodigoDeAsync(cuenta, codigo, proposito, ct) is null ? null : cuenta;
    }

    /// <summary>Revisa el código de esta cuenta y propósito (vence a los 15 minutos, 5 intentos). Si es el bueno, lo gasta y devuelve la fila.</summary>
    private async Task<CodigoDeCuentaFila?> RevisarCodigoDeAsync(Cuenta cuenta, string? codigo, string proposito, CancellationToken ct)
    {
        if (codigo is not { Length: 6 } || !codigo.All(char.IsAsciiDigit))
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
        return fila;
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
