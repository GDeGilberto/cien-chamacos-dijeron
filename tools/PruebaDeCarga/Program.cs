// Prueba de carga: crea partidas, les conecta tableros y un staff, manda comandos y mide cuánto tarda cada cambio en
// llegar a todos los tableros. Uso y resultados: docs/15-pruebas-de-carga.md. Nunca contra producción.
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;

var url = new Uri(Opcion("--url", "http://localhost:5080"));
var pin = Environment.GetEnvironmentVariable("PIN_STAFF") ?? Opcion("--pin", "1234");
var partidas = Numero("--partidas", 5);
var tableros = Numero("--tableros", 20);
var segundos = Numero("--segundos", 30);
var cadaMs = Numero("--cada-ms", 500);

var galletas = new CookieContainer();
using var manejador = new HttpClientHandler { CookieContainer = galletas };
using var http = new HttpClient(manejador) { BaseAddress = url };
using (var sesion = await http.PostAsJsonAsync("/api/sesion", new { rol = "Staff", pin }))
{
    sesion.EnsureSuccessStatusCode();
}

var cookie = galletas.GetCookieHeader(url);
var demoras = new ConcurrentBag<double>();
var fallas = new ConcurrentDictionary<string, int>();
var comandos = 0;

Console.WriteLine($"{partidas} partidas x {tableros} tableros = {partidas * (tableros + 1)} conexiones, {segundos} s contra {url}");
var reloj = Stopwatch.StartNew();
await Task.WhenAll(Enumerable.Range(1, partidas).Select(JugarAsync));

var orden = demoras.Order().ToList();
Console.WriteLine($"comandos: {comandos} · entregas a tableros: {orden.Count} · duración total: {reloj.Elapsed.TotalSeconds:F0} s");
if (orden.Count > 0)
{
    Console.WriteLine($"demora ms: mediana {Percentil(50):F0} · p95 {Percentil(95):F0} · p99 {Percentil(99):F0} · máxima {orden[^1]:F0}");
}

foreach (var (falla, veces) in fallas)
{
    Console.WriteLine($"FALLA x{veces}: {falla}");
}

return fallas.IsEmpty ? 0 : 1;

double Percentil(int p) => orden[Math.Min(orden.Count - 1, orden.Count * p / 100)];

async Task JugarAsync(int numero)
{
    var conexiones = new List<HubConnection>();
    try
    {
        using var creada = await http.PostAsJsonAsync("/api/partidas", new
        {
            equipoA = new { nombre = $"Carga A{numero}" },
            equipoB = new { nombre = $"Carga B{numero}" },
        });
        creada.EnsureSuccessStatusCode();
        var id = (await creada.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("partidaId").GetString()!;

        var enviadoEn = 0L;
        var faltan = 0;
        TaskCompletionSource llegaron = new();
        for (var i = 0; i < tableros; i++)
        {
            var tablero = await ConectarAsync(null);
            conexiones.Add(tablero);
            tablero.On<JsonElement>("Vista", _ =>
            {
                var desde = Interlocked.Read(ref enviadoEn);
                if (desde != 0)
                {
                    demoras.Add(Stopwatch.GetElapsedTime(desde).TotalMilliseconds);
                    if (Interlocked.Decrement(ref faltan) == 0)
                    {
                        llegaron.TrySetResult();
                    }
                }
            });
            await tablero.InvokeAsync<JsonElement>("Unirse", id, "Tablero");
        }

        var staff = await ConectarAsync(cookie);
        conexiones.Add(staff);
        await staff.InvokeAsync<JsonElement>("Unirse", id, "Staff");
        await Task.Delay(1000); // que terminen de llegar las vistas de las conexiones

        // Alternar el modo manual no pide turno, guarda un evento y publica a todos: es el camino completo de un comando.
        var manual = true; // la partida nace en modo manual (D-44)
        var fin = Stopwatch.StartNew();
        while (fin.Elapsed < TimeSpan.FromSeconds(segundos))
        {
            manual = !manual;
            faltan = tableros;
            llegaron = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            Interlocked.Exchange(ref enviadoEn, Stopwatch.GetTimestamp());
            await EnviarAsync(staff, "CambiarModoManual", new { activo = manual });
            Interlocked.Increment(ref comandos);
            if (tableros > 0 && await Task.WhenAny(llegaron.Task, Task.Delay(5000)) != llegaron.Task)
            {
                fallas.AddOrUpdate("un cambio tardó más de 5 s en llegar", 1, (_, n) => n + 1);
            }

            await Task.Delay(cadaMs);
        }

        Interlocked.Exchange(ref enviadoEn, 0);
        await EnviarAsync(staff, "TerminarPartida", new { });
    }
#pragma warning disable CA1031 // Se cuenta y se informa al final; las demás partidas siguen.
    catch (Exception e)
#pragma warning restore CA1031
    {
        fallas.AddOrUpdate(e.Message, 1, (_, n) => n + 1);
    }
    finally
    {
        foreach (var conexion in conexiones)
        {
            await conexion.DisposeAsync();
        }
    }
}

async Task EnviarAsync(HubConnection staff, string tipo, object payload)
{
    var r = await staff.InvokeAsync<JsonElement>("Enviar", new { tipo, commandId = Guid.NewGuid(), payload });
    if (!r.GetProperty("aceptado").GetBoolean())
    {
        fallas.AddOrUpdate($"{tipo} rechazado", 1, (_, n) => n + 1);
    }
}

async Task<HubConnection> ConectarAsync(string? galleta)
{
    var conexion = new HubConnectionBuilder()
        .WithUrl(new Uri(url, "/hub/juego"), o =>
        {
            if (galleta is not null)
            {
                o.Headers["Cookie"] = galleta;
            }
        })
        .Build();
    await conexion.StartAsync();
    return conexion;
}

string Opcion(string nombre, string porDefecto)
{
    var i = Array.IndexOf(args, nombre);
    return i >= 0 && i + 1 < args.Length ? args[i + 1] : porDefecto;
}

int Numero(string nombre, int porDefecto) => int.Parse(Opcion(nombre, porDefecto.ToString(CultureInfo.InvariantCulture)), CultureInfo.InvariantCulture);
