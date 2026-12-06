using CienChamacos.Api.Composicion;
using CienChamacos.Api.Operacion;

// M11: `dotnet CienChamacos.Api.dll --healthcheck` lo usa el HEALTHCHECK de Docker (la imagen no trae curl).
if (ChequeoDeSalud.Pedido(args))
{
    return await ChequeoDeSalud.EjecutarAsync(Environment.GetEnvironmentVariable);
}

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddJuego(builder.Configuration);

var app = builder.Build();
app.UseJuego();

await app.RunAsync();
return 0;

/// <summary>Visible para las pruebas de integración (WebApplicationFactory).</summary>
public partial class Program;
