using CienChamacos.Api.Administracion;
using CienChamacos.Application;
using CienChamacos.Infrastructure;
using CienChamacos.Infrastructure.Persistencia;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace CienChamacos.Api.Operacion;

/// <summary>
/// Cumple lo que dicen los términos y el aviso de privacidad. Cada 6 horas:
/// <list type="bullet">
/// <item>R-DAT-01: borra, con todo su log, las partidas de sala ya terminadas sin actividad en <c>Juego:RetencionPartidasDias</c> (30).</item>
/// <item>R-DAT-02: a las cuentas sin rol que llevan <c>Juego:RetencionCuentasDias</c> (365) sin entrar les avisa por correo con
/// <c>Juego:AvisoDeBorradoCuentasDias</c> (30) de anticipación; si siguen sin entrar, las borra. Entrar de nuevo cancela el aviso.
/// Nunca toca cuentas con rol de administración. Las cuentas que no traen fecha de último acceso se marcan con la de hoy.</item>
/// </list>
/// </summary>
internal sealed partial class RetencionDeDatos(
    IServiceScopeFactory ambitos,
    IDbContextFactory<JuegoDbContext> fabrica,
    ILogDeEventos log,
    ICorreo correo,
    TimeProvider tiempo,
    IOptions<OpcionesDelJuego> opciones,
    ILogger<RetencionDeDatos> logger) : BackgroundService
{
    public static readonly TimeSpan Cada = TimeSpan.FromHours(6);

    public async Task RevisarAsync(CancellationToken ct)
    {
        await BorrarPartidasAsync(ct);
        await BorrarSinConfirmarAsync(ct);
        await RevisarCuentasAsync(ct);
    }

    private async Task BorrarPartidasAsync(CancellationToken ct)
    {
        var dias = opciones.Value.RetencionPartidasDias;
        if (dias <= 0)
        {
            return;
        }

        var borradas = await log.BorrarPartidasTerminadasAsync(tiempo.GetUtcNow() - TimeSpan.FromDays(dias), ct);
        if (borradas > 0)
        {
            LogPartidasBorradas(logger, borradas, dias);
        }
    }

    /// <summary>Borra las cuentas que nunca confirmaron su correo y llevan <c>Juego:RetencionSinConfirmarHoras</c> (48) desde que se registraron:
    /// sin esto, cada registro falso o abandonado se quedaría para siempre. No tienen partidas, sala ni rol.</summary>
    private async Task BorrarSinConfirmarAsync(CancellationToken ct)
    {
        var horas = opciones.Value.RetencionSinConfirmarHoras;
        if (horas <= 0)
        {
            return;
        }

        var ahora = tiempo.GetUtcNow();
        var ahoraMs = ahora.ToUnixTimeMilliseconds();
        var limite = (ahora - TimeSpan.FromHours(horas)).ToUnixTimeMilliseconds();
        List<string> ids;
        await using (var db = await fabrica.CreateDbContextAsync(ct))
        {
            // Las cuentas anteriores a esta regla no traen fecha: cuentan desde hoy.
            await db.Users.Where(u => u.Rol == RolDeCuenta.Ninguno && !u.EmailConfirmed && u.UltimoAccesoEpochMs == null)
                .ExecuteUpdateAsync(c => c.SetProperty(u => u.UltimoAccesoEpochMs, ahoraMs), ct);
            ids = await db.Users.AsNoTracking()
                .Where(u => u.Rol == RolDeCuenta.Ninguno && !u.EmailConfirmed && u.UltimoAccesoEpochMs < limite)
                .Select(u => u.Id)
                .Take(500)
                .ToListAsync(ct);
        }

        var borradas = 0;
        foreach (var id in ids)
        {
            await using var ambito = ambitos.CreateAsyncScope();
            var usuarios = ambito.ServiceProvider.GetRequiredService<UserManager<Cuenta>>();
            if (await usuarios.FindByIdAsync(id) is { EmailConfirmed: false } cuenta
                && await ambito.ServiceProvider.GetRequiredService<ServicioDeUsuarios>().EliminarAsync(cuenta, ct) is not null)
            {
                borradas++;
            }
        }

        if (borradas > 0)
        {
            LogSinConfirmarBorradas(logger, borradas, horas);
        }
    }

    private async Task RevisarCuentasAsync(CancellationToken ct)
    {
        var dias = opciones.Value.RetencionCuentasDias;
        if (dias <= 0)
        {
            return;
        }

        var aviso = Math.Clamp(opciones.Value.AvisoDeBorradoCuentasDias, 1, dias);
        var ahora = tiempo.GetUtcNow();
        var ahoraMs = ahora.ToUnixTimeMilliseconds();

        await using (var db = await fabrica.CreateDbContextAsync(ct))
        {
            await db.Users.Where(u => u.Rol == RolDeCuenta.Ninguno && u.UltimoAccesoEpochMs == null)
                .ExecuteUpdateAsync(c => c.SetProperty(u => u.UltimoAccesoEpochMs, ahoraMs), ct);
        }

        await AvisarAsync(ahora, dias, aviso, ct);
        await BorrarCuentasAsync(ahora, dias, aviso, ct);
    }

    /// <summary>Avisa por correo a quien está a <paramref name="aviso"/> días de perder su cuenta. Si el correo no sale, se reintenta en la próxima revisión.</summary>
    private async Task AvisarAsync(DateTimeOffset ahora, int dias, int aviso, CancellationToken ct)
    {
        if (!correo.Disponible)
        {
            return;
        }

        var limite = (ahora - TimeSpan.FromDays(dias - aviso)).ToUnixTimeMilliseconds();
        List<(string Id, string Correo)> porAvisar;
        await using (var db = await fabrica.CreateDbContextAsync(ct))
        {
            porAvisar = (await db.Users.AsNoTracking()
                .Where(u => u.Rol == RolDeCuenta.Ninguno && u.EmailConfirmed && u.Email != null && u.UltimoAccesoEpochMs < limite && u.AvisoDeBorradoEpochMs == null)
                .Select(u => new { u.Id, Correo = u.Email! })
                .Take(100)
                .ToListAsync(ct)).Select(x => (x.Id, x.Correo)).ToList();
        }

        foreach (var (id, para) in porAvisar)
        {
            try
            {
                var fecha = (ahora + TimeSpan.FromDays(aviso)).ToString("d 'de' MMMM 'de' yyyy", new System.Globalization.CultureInfo("es-MX"));
                await correo.EnviarAsync(
                    para,
                    "Tu cuenta de Cien Chamacos Dijeron se va a borrar",
                    $"Hola. Llevas mucho tiempo sin entrar a Cien Chamacos Dijeron, así que tu cuenta se borrará el {fecha}.\n\n"
                    + "Si quieres conservarla, solo entra con tu correo y tu contraseña antes de esa fecha y no pasará nada.\n\n"
                    + "Si ya no la quieres, no tienes que hacer nada.",
                    PlantillaDeCorreo.Armar(
                        "Tu cuenta se va a borrar",
                        [
                            $"Llevas mucho tiempo sin entrar a Cien Chamacos Dijeron, así que tu cuenta se borrará el {fecha}.",
                            "Si quieres conservarla, solo entra con tu correo y tu contraseña antes de esa fecha y no pasará nada.",
                            "Si ya no la quieres, no tienes que hacer nada.",
                        ]),
                    ct);
                await using var db = await fabrica.CreateDbContextAsync(ct);
                var ms = ahora.ToUnixTimeMilliseconds();
                await db.Users.Where(u => u.Id == id).ExecuteUpdateAsync(c => c.SetProperty(u => u.AvisoDeBorradoEpochMs, ms), ct);
                LogAvisada(logger);
            }
#pragma warning disable CA1031 // Un correo que no sale no debe frenar a las demás cuentas; se reintenta en 6 horas.
            catch (Exception ex) when (ex is not OperationCanceledException)
#pragma warning restore CA1031
            {
                LogFallaAviso(logger, ex);
            }
        }
    }

    private async Task BorrarCuentasAsync(DateTimeOffset ahora, int dias, int aviso, CancellationToken ct)
    {
        var sinEntrar = (ahora - TimeSpan.FromDays(dias)).ToUnixTimeMilliseconds();
        var avisadaAntes = (ahora - TimeSpan.FromDays(aviso)).ToUnixTimeMilliseconds();
        List<string> ids;
        await using (var db = await fabrica.CreateDbContextAsync(ct))
        {
            ids = await db.Users.AsNoTracking()
                .Where(u => u.Rol == RolDeCuenta.Ninguno && u.UltimoAccesoEpochMs < sinEntrar && u.AvisoDeBorradoEpochMs != null && u.AvisoDeBorradoEpochMs <= avisadaAntes)
                .Select(u => u.Id)
                .Take(100)
                .ToListAsync(ct);
        }

        foreach (var id in ids)
        {
            await using var ambito = ambitos.CreateAsyncScope();
            var usuarios = ambito.ServiceProvider.GetRequiredService<UserManager<Cuenta>>();
            if (await usuarios.FindByIdAsync(id) is not { } cuenta)
            {
                continue;
            }

            var correoDeLaCuenta = cuenta.Email;
            if (await ambito.ServiceProvider.GetRequiredService<ServicioDeUsuarios>().EliminarAsync(cuenta, ct) is not null)
            {
                await ambito.ServiceProvider.GetRequiredService<ServicioDeAuditoria>().RegistrarAsync(null, "borrar-cuenta-inactiva", correoDeLaCuenta, $"{dias} días sin entrar", ct);
                LogCuentaBorrada(logger, dias);
            }
        }
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var reloj = new PeriodicTimer(Cada, tiempo);
        do
        {
            try
            {
                await RevisarAsync(stoppingToken);
            }
#pragma warning disable CA1031 // Se reintenta en 6 horas; una falla no debe tirar el servidor.
            catch (Exception ex) when (ex is not OperationCanceledException)
#pragma warning restore CA1031
            {
                LogFalla(logger, ex);
            }
        }
        while (await reloj.WaitForNextTickAsync(stoppingToken));
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Retención: {Cuantas} partidas terminadas borradas (más de {Dias} días sin actividad)")]
    private static partial void LogPartidasBorradas(ILogger logger, int cuantas, int dias);

    [LoggerMessage(Level = LogLevel.Information, Message = "Retención: {Cuantas} cuentas sin confirmar borradas (más de {Horas} horas)")]
    private static partial void LogSinConfirmarBorradas(ILogger logger, int cuantas, int horas);

    [LoggerMessage(Level = LogLevel.Information, Message = "Retención: aviso de borrado enviado a una cuenta")]
    private static partial void LogAvisada(ILogger logger);

    [LoggerMessage(Level = LogLevel.Information, Message = "Retención: una cuenta se borró por {Dias} días sin entrar")]
    private static partial void LogCuentaBorrada(ILogger logger, int dias);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Retención: no se pudo avisar a una cuenta; se reintenta en la próxima revisión")]
    private static partial void LogFallaAviso(ILogger logger, Exception ex);

    [LoggerMessage(Level = LogLevel.Error, Message = "Falló la revisión de retención de datos")]
    private static partial void LogFalla(ILogger logger, Exception ex);
}
