using CienChamacos.Api.Composicion;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddJuego(builder.Configuration);

var app = builder.Build();
app.UseJuego();

await app.RunAsync();

/// <summary>Visible para las pruebas de integración (WebApplicationFactory).</summary>
public partial class Program;
