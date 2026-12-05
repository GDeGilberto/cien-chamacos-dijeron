var builder = WebApplication.CreateBuilder(args);

var app = builder.Build();

app.MapGet("/salud", () => Results.Ok(new { estado = "ok" }));

await app.RunAsync();

/// <summary>Visible para las pruebas de integración (WebApplicationFactory).</summary>
public partial class Program;
