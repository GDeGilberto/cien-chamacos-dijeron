using CienChamacos.Api.Sesion;
using CienChamacos.Infrastructure.Persistencia;

namespace CienChamacos.Api.Cuentas;

/// <summary>R-ADM-11: las acciones sensibles (dar o quitar un rol, eliminar una cuenta, cambiar un correo o la propia contraseña) piden la
/// contraseña actual de quien actúa en el cuerpo de la petición, y el servidor la verifica. Se limita a 5 intentos fallidos cada 10 minutos
/// por cuenta que actúa: una cookie robada no sirve para adivinar la contraseña.</summary>
internal static class ConfirmarConContrasena
{
    /// <summary>Null si la contraseña es la de <paramref name="actor"/>; si no, la respuesta que hay que devolver (429 o 400 <c>contrasena</c>).</summary>
    public static async Task<IResult?> ExigirAsync(HttpContext http, Cuenta actor, string? contrasena, ServicioDeCuentas cuentas, LimitesDePin limites)
    {
        if (limites.PorConfirmacion.IntentarConsumir(actor.Id, out var reintentarEn) is not { } ficha)
        {
            return EndpointsDeSesion.Limitado(http, reintentarEn);
        }

        if (!await cuentas.ContrasenaEsDeAsync(actor, contrasena))
        {
            return Results.BadRequest(new { error = "contrasena" });
        }

        limites.PorConfirmacion.Devolver(actor.Id, ficha);
        return null;
    }
}
