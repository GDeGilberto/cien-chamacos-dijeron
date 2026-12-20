using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Threading.Channels;
using CienChamacos.Domain;
using CienChamacos.Infrastructure;
using CienChamacos.Infrastructure.Persistencia;
using CienChamacos.Pruebas.Falsos;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace CienChamacos.Api.Tests;

/// <summary>
/// Host real con SQLite en un archivo temporal y el motor falso. Dos fábricas sobre la misma
/// <see cref="Carpeta"/> simulan un reinicio del servidor.
/// </summary>
public sealed class FabricaDeJuego : WebApplicationFactory<Program>
{
    public const string PinStaff = "2412";
    public const string PinPresentador = "2512";
    public const string ClaveOps = "clave-de-prueba";

    public FabricaDeJuego(string? carpeta = null)
    {
        Carpeta = carpeta ?? Path.Combine(Path.GetTempPath(), "ccd-pruebas-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(Carpeta);
        var csv = new StringBuilder("id,categoria,pregunta,respuesta1,puntos1,respuesta2,puntos2,respuesta3,puntos3\n");
        foreach (var p in Datos.Preguntas)
        {
            csv.Append(p.Id).Append(',').Append(p.Categoria).Append(',').Append(p.Texto);
            foreach (var r in p.Respuestas)
            {
                csv.Append(',').Append(r.Texto).Append(',').Append(r.Puntos);
            }

            csv.Append('\n');
        }

        File.WriteAllText(Path.Combine(Carpeta, "preguntas.csv"), csv.ToString());
    }

    public string Carpeta { get; }

    /// <summary>PIN de staff que usa este host (para simular que se cambió entre dos arranques).</summary>
    public string PinDeStaff { get; init; } = PinStaff;

    /// <summary>Cambios extra a los servicios del host (por ejemplo, un espía del servicio de partidas).</summary>
    public Action<IServiceCollection>? ServiciosExtra { get; init; }

    /// <summary>Claves de configuración que sustituyen a las de abajo (por ejemplo, topes más bajos).</summary>
    public Dictionary<string, string> Ajustes { get; init; } = [];

    public string ArchivoDb => Path.Combine(Carpeta, "juego.db");

    public string CarpetaMusica => Path.Combine(Carpeta, "musica");

    public string CarpetaRespaldos => Path.Combine(Carpeta, "respaldos");

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Pruebas");
        builder.UseSetting("ConnectionStrings:Juego", $"Data Source={ArchivoDb}");
        builder.UseSetting("Juego:PinStaff", PinDeStaff);
        builder.UseSetting("Juego:PinPresentador", PinPresentador);
        builder.UseSetting("Juego:OpsClave", ClaveOps);
        builder.UseSetting("Juego:PreguntasCsv", UsarMotorReal
            ? Path.Combine(RaizDelRepo(), "deploy", "preguntas-ejemplo.csv")
            : Path.Combine(Carpeta, "preguntas.csv"));
        builder.UseSetting("Juego:CarpetaRespaldos", CarpetaRespaldos);
        builder.UseSetting("Juego:CarpetaMusica", CarpetaMusica);
        builder.UseSetting("Juego:CarpetaLlaves", Path.Combine(Carpeta, "llaves"));
        builder.UseSetting("Juego:MigrarAlArrancar", "true");
        foreach (var (clave, valor) in Ajustes)
        {
            builder.UseSetting(clave, valor);
        }

        builder.ConfigureTestServices(s =>
        {
            s.AddSingleton<IStartupFilter>(new IpRemotaFija(IpRemota));
            if (UsarMotorReal)
            {
                ServiciosExtra?.Invoke(s);
                return;
            }

            s.RemoveAll<IMotor>();
            s.AddSingleton<IMotor, MotorFalso>();
            s.RemoveAll<IProyector>();
            s.AddSingleton<IProyector, ProyectorFalso>();
            s.RemoveAll<SerializadorDeEventos>();
            s.AddSingleton(new SerializadorDeEventos([typeof(MotorFalso).Assembly]));
            ServiciosExtra?.Invoke(s);
        });
    }

    /// <summary>Usa el motor y el proyector reales del Domain y el CSV de ejemplo, en vez de los falsos.</summary>
    public bool UsarMotorReal { get; init; }

    private static string RaizDelRepo()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "CienChamacos.slnx")))
        {
            dir = dir.Parent;
        }

        return dir?.FullName ?? throw new InvalidOperationException("No encontré CienChamacos.slnx");
    }

    /// <summary>IP desde la que "llegan" las solicitudes. TestServer no pone IP remota y, con null, ForwardedHeaders
    /// creería cualquier X-Forwarded-For; por defecto se simula un celular de la LAN del evento, como con Kestrel.</summary>
    public IPAddress IpRemota { get; init; } = IPAddress.Parse("192.168.1.50");

    private sealed class IpRemotaFija(IPAddress ip) : IStartupFilter
    {
        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
        {
            app.Use((contexto, siguiente) =>
            {
                contexto.Connection.RemoteIpAddress ??= ip;
                return siguiente(contexto);
            });
            next(app);
        };
    }

    public HttpClient ClienteSinCookies() => CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = false });

    /// <summary>Inicia sesión y devuelve el valor para el header Cookie.</summary>
    public async Task<string> IniciarSesionAsync(Rol rol, string pin)
    {
        using var cliente = ClienteSinCookies();
        using var respuesta = await cliente.PostAsJsonAsync("/api/sesion", new { rol = rol.ToString(), pin });
        respuesta.EnsureSuccessStatusCode();
        var cookie = respuesta.Headers.GetValues("Set-Cookie").Single(c => c.StartsWith("cc_sesion=", StringComparison.Ordinal));
        return cookie.Split(';')[0];
    }

    /// <summary>Crea una cuenta confirmada con ese rol de administración y devuelve la cookie de su sesión.</summary>
    public async Task<string> IniciarSesionDeAdminAsync(RolDeCuenta rol = RolDeCuenta.Admin, string correo = "admin@correo.com")
    {
        await using (var alcance = Services.CreateAsyncScope())
        {
            var usuarios = alcance.ServiceProvider.GetRequiredService<Microsoft.AspNetCore.Identity.UserManager<Cuenta>>();
            var cuenta = new Cuenta { UserName = correo, Email = correo, Nombre = "Admin", EmailConfirmed = true, Rol = rol };
            var creada = await usuarios.CreateAsync(cuenta, "Clave12345");
            if (!creada.Succeeded)
            {
                throw new InvalidOperationException(string.Join(", ", creada.Errors.Select(e => e.Description)));
            }
        }

        using var cliente = ClienteSinCookies();
        using var respuesta = await cliente.PostAsJsonAsync("/api/cuentas/entrar", new { correo, contrasena = "Clave12345" });
        respuesta.EnsureSuccessStatusCode();
        return respuesta.Headers.GetValues("Set-Cookie").Single(c => c.StartsWith("cc_sesion=", StringComparison.Ordinal)).Split(';')[0];
    }

    /// <summary>Las pruebas que dependen del orden del CSV piden <c>ordenAleatorio: false</c>; sin el campo el servidor baraja (D-43).</summary>
    /// <remarks>Las que dependen de relojes lo piden aquí: sin el campo el servidor arranca en modo manual (D-44). Por eso
    /// el valor por defecto de este asistente es <c>modoManual: false</c>, como las partidas de antes.</remarks>
    public async Task<string> CrearPartidaAsync(string cookieStaff, bool ordenAleatorio = false, bool modoManual = false)
    {
        using var cliente = ClienteSinCookies();
        using var solicitud = new HttpRequestMessage(HttpMethod.Post, "/api/partidas")
        {
            Content = JsonContent.Create(new
            {
                equipoA = new { nombre = "Los Tamaleros", integrantes = new[] { "Luis", "Ana" } },
                equipoB = new { nombre = "Las Pozoleras", integrantes = new[] { "Carmen", "Diana" } },
                ordenAleatorio,
                modoManual,
            }),
        };
        solicitud.Headers.Add("Cookie", cookieStaff);
        using var respuesta = await cliente.SendAsync(solicitud);
        respuesta.EnsureSuccessStatusCode();
        var cuerpo = await respuesta.Content.ReadFromJsonAsync<JsonElement>();
        return cuerpo.GetProperty("partidaId").GetString()!;
    }

    public async Task<Pantalla> ConectarAsync(string? cookie = null, string? instancia = null)
    {
        var conexion = new HubConnectionBuilder()
            .WithUrl(new Uri(Server.BaseAddress, instancia is null ? "hub/juego" : $"hub/juego?instancia={instancia}"), o =>
            {
                o.HttpMessageHandlerFactory = _ => Server.CreateHandler();
                o.Transports = HttpTransportType.LongPolling;
                if (cookie is not null)
                {
                    o.Headers["Cookie"] = cookie;
                }
            })
            .AddJsonProtocol(o => JsonJuego.Configurar(o.PayloadSerializerOptions))
            .Build();
        var pantalla = new Pantalla(conexion);
        await conexion.StartAsync();
        return pantalla;
    }

    public override async ValueTask DisposeAsync()
    {
        await base.DisposeAsync();
        SqliteConnection.ClearAllPools();
    }

    public void BorrarCarpeta()
    {
        SqliteConnection.ClearAllPools();
        try
        {
            Directory.Delete(Carpeta, recursive: true);
        }
        catch (IOException)
        {
            // Windows puede tardar en soltar el archivo; es una carpeta temporal.
        }
    }
}

/// <summary>Una pantalla conectada al hub: guarda todo lo que recibe.</summary>
public sealed class Pantalla : IAsyncDisposable
{
    private readonly Channel<JsonElement> _vistas = Channel.CreateUnbounded<JsonElement>();
    private readonly List<JsonElement> _recibidas = [];
    private readonly List<JsonElement> _avisos = [];

    public Pantalla(HubConnection conexion)
    {
        Conexion = conexion;
        conexion.On<JsonElement>("Vista", v =>
        {
            lock (_recibidas)
            {
                _recibidas.Add(v.Clone());
            }

            _vistas.Writer.TryWrite(v.Clone());
        });
        conexion.On<JsonElement>("Aviso", a =>
        {
            lock (_avisos)
            {
                _avisos.Add(a.Clone());
            }
        });
        foreach (var nombre in new[] { "SolicitudDeEntrada", "SolicitudCancelada", "EntradaResuelta", "Desplazado" })
        {
            conexion.On<JsonElement>(nombre, e =>
            {
                lock (_eventos)
                {
                    _eventos.Add((nombre, e.Clone()));
                }
            });
        }
    }

    private readonly List<(string Nombre, JsonElement Datos)> _eventos = [];

    /// <summary>R-SAL-13: espera el primer evento de ese nombre (SolicitudDeEntrada, EntradaResuelta, Desplazado, SolicitudCancelada).</summary>
    public async Task<JsonElement> EsperarEventoAsync(string nombre, int segundos = 10)
    {
        var limite = DateTime.UtcNow.AddSeconds(segundos);
        while (DateTime.UtcNow < limite)
        {
            lock (_eventos)
            {
                var hay = _eventos.FindIndex(e => e.Nombre == nombre);
                if (hay >= 0)
                {
                    return _eventos[hay].Datos;
                }
            }

            await Task.Delay(25);
        }

        throw new TimeoutException($"No llegó el evento {nombre}");
    }

    public bool LlegoEvento(string nombre)
    {
        lock (_eventos)
        {
            return _eventos.Exists(e => e.Nombre == nombre);
        }
    }

    public Task<JsonElement> PedirEntradaAsync(Rol rol) => Conexion.InvokeAsync<JsonElement>("PedirEntrada", rol.ToString());

    public Task<JsonElement> NoMolestarAsync(Rol rol, bool activo) => Conexion.InvokeAsync<JsonElement>("NoMolestar", rol.ToString(), activo);

    public Task<bool> ResponderEntradaAsync(bool permitir) => Conexion.InvokeAsync<bool>("ResponderEntrada", permitir);

    public Task CancelarEntradaAsync() => Conexion.InvokeAsync("CancelarEntrada");

    /// <summary>R-SAL-14: el dueño de la cuenta toma el árbitro o el presentador sin permiso del titular.</summary>
    public Task<JsonElement> TomarControlAsync(Rol rol) => Conexion.InvokeAsync<JsonElement>("TomarControl", rol.ToString());

    public HubConnection Conexion { get; }

    public IReadOnlyList<JsonElement> Recibidas
    {
        get
        {
            lock (_recibidas)
            {
                return [.. _recibidas];
            }
        }
    }

    public IReadOnlyList<JsonElement> Avisos
    {
        get
        {
            lock (_avisos)
            {
                return [.. _avisos];
            }
        }
    }

    public Task<JsonElement> UnirseAsync(string partidaId, Rol rol) =>
        Conexion.InvokeAsync<JsonElement>("Unirse", partidaId, rol.ToString());

    public Task<JsonElement> EnviarAsync(string tipo, object? payload = null, Guid? commandId = null, long? turnoId = null) =>
        Conexion.InvokeAsync<JsonElement>("Enviar", new
        {
            tipo,
            commandId = commandId ?? Guid.NewGuid(),
            turnoId,
            payload = payload ?? new { },
        });

    /// <summary>Espera la primera vista recibida que cumpla la condición.</summary>
    public async Task<JsonElement> EsperarVistaAsync(Func<JsonElement, bool> condicion)
    {
        using var limite = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        while (true)
        {
            var vista = await _vistas.Reader.ReadAsync(limite.Token);
            if (condicion(vista))
            {
                return vista;
            }
        }
    }

    public ValueTask DisposeAsync() => Conexion.DisposeAsync();
}

