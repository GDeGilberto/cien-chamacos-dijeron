using System.Security.Cryptography;
using System.Text;
using CienChamacos.Application;
using CienChamacos.Infrastructure;
using CienChamacos.Infrastructure.Persistencia;
using Microsoft.Extensions.Options;

namespace CienChamacos.Api.Operacion;

/// <summary><c>/salud</c> y <c>/ops/*</c>. Los de <c>/ops</c> piden el header <c>X-Ops-Clave</c> (A12).</summary>
internal static class EndpointsDeOperacion
{
    public const string HeaderClave = "X-Ops-Clave";

    public static void MapOperacion(this IEndpointRouteBuilder app)
    {
        app.MapGet("/salud", () => Results.Ok(new { estado = "ok" }));

        var ops = app.MapGroup("/ops").AddEndpointFilter(ValidarClaveAsync);
        ops.MapGet("/estado", async (ILogDeEventos log, CancellationToken ct) =>
            Results.Ok(new { partidasActivas = await log.PartidasActivasAsync(ct) }));
        ops.MapGet("/metricas", async (Metricas metricas, CancellationToken ct) => Results.Ok(await metricas.LeerAsync(ct)));
        ops.MapPost("/respaldo", async (ServicioDeRespaldos respaldos, CancellationToken ct) =>
            Results.Ok(new { archivo = await respaldos.RespaldarAsync(ct) }));
    }

    private static async ValueTask<object?> ValidarClaveAsync(EndpointFilterInvocationContext contexto, EndpointFilterDelegate siguiente)
    {
        var esperada = contexto.HttpContext.RequestServices.GetRequiredService<IOptions<OpcionesDelJuego>>().Value.OpsClave;
        var recibida = contexto.HttpContext.Request.Headers[HeaderClave].ToString();
        if (esperada.Length == 0 || recibida.Length == 0 || !Iguales(esperada, recibida))
        {
            return Results.Unauthorized();
        }

        return await siguiente(contexto);
    }

    private static bool Iguales(string a, string b) =>
        CryptographicOperations.FixedTimeEquals(SHA256.HashData(Encoding.UTF8.GetBytes(a)), SHA256.HashData(Encoding.UTF8.GetBytes(b)));
}
