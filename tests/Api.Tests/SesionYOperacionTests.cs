using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CienChamacos.Api.Sesion;
using CienChamacos.Domain;
using CienChamacos.Infrastructure.Persistencia;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace CienChamacos.Api.Tests;

public sealed class SesionYOperacionTests : IAsyncLifetime, IDisposable
{
    private readonly FabricaDeJuego _fabrica = new();

    public Task InitializeAsync() => Task.CompletedTask;

    [Fact]
    public async Task Salud_responde_ok()
    {
        using var cliente = _fabrica.CreateClient();
        var cuerpo = await cliente.GetFromJsonAsync<JsonElement>("/salud");
        Assert.Equal("ok", cuerpo.GetProperty("estado").GetString());
    }

    [Fact]
    public async Task A4_PIN_correcto_da_cookie_HttpOnly_y_SameSite_Strict()
    {
        using var cliente = _fabrica.ClienteSinCookies();
        using var respuesta = await cliente.PostAsJsonAsync("/api/sesion", new { rol = "Staff", pin = FabricaDeJuego.PinStaff });

        Assert.Equal(HttpStatusCode.NoContent, respuesta.StatusCode);
        var cookie = respuesta.Headers.GetValues("Set-Cookie").Single(c => c.StartsWith("cc_sesion=", StringComparison.Ordinal));
        Assert.Contains("httponly", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("samesite=strict", cookie, StringComparison.OrdinalIgnoreCase);
    }

    [Theory]
    [InlineData("Staff", FabricaDeJuego.PinPresentador)]
    [InlineData("Presentador", FabricaDeJuego.PinStaff)]
    [InlineData("Staff", "")]
    public async Task PIN_incorrecto_da_401(string rol, string pin)
    {
        using var cliente = _fabrica.ClienteSinCookies();
        using var respuesta = await cliente.PostAsJsonAsync("/api/sesion", new { rol, pin });

        Assert.Equal(HttpStatusCode.Unauthorized, respuesta.StatusCode);
        Assert.False(respuesta.Headers.Contains("Set-Cookie"));
    }

    [Fact]
    public async Task El_tablero_no_pide_sesion()
    {
        using var cliente = _fabrica.ClienteSinCookies();
        using var respuesta = await cliente.PostAsJsonAsync("/api/sesion", new { rol = "Tablero", pin = "0000" });

        Assert.Equal(HttpStatusCode.BadRequest, respuesta.StatusCode);
    }

    [Fact]
    public async Task A3_tras_5_fallos_en_un_minuto_el_sexto_intento_da_429_aunque_el_PIN_sea_correcto()
    {
        using var cliente = _fabrica.ClienteSinCookies();
        for (var i = 0; i < 5; i++)
        {
            using var fallo = await cliente.PostAsJsonAsync("/api/sesion", new { rol = "Staff", pin = "0000" });
            Assert.Equal(HttpStatusCode.Unauthorized, fallo.StatusCode);
        }

        using var sexto = await cliente.PostAsJsonAsync("/api/sesion", new { rol = "Staff", pin = FabricaDeJuego.PinStaff });

        Assert.Equal(HttpStatusCode.TooManyRequests, sexto.StatusCode);
        Assert.True(sexto.Headers.Contains("Retry-After"));
    }

    [Fact]
    public async Task M1_intentos_en_paralelo_no_pasan_de_5_fallos()
    {
        using var cliente = _fabrica.ClienteSinCookies();

        var respuestas = await Task.WhenAll(Enumerable.Range(0, 20).Select(_ =>
            cliente.PostAsJsonAsync("/api/sesion", new { rol = "Staff", pin = "0000" })));

        Assert.Equal(5, respuestas.Count(r => r.StatusCode == HttpStatusCode.Unauthorized));
        Assert.Equal(15, respuestas.Count(r => r.StatusCode == HttpStatusCode.TooManyRequests));
        foreach (var r in respuestas)
        {
            r.Dispose();
        }
    }

    [Fact]
    public async Task M1_un_PIN_correcto_no_cuenta_como_fallo()
    {
        using var cliente = _fabrica.ClienteSinCookies();
        for (var i = 0; i < 4; i++)
        {
            using var fallo = await cliente.PostAsJsonAsync("/api/sesion", new { rol = "Staff", pin = "0000" });
        }

        using var correcto = await cliente.PostAsJsonAsync("/api/sesion", new { rol = "Staff", pin = FabricaDeJuego.PinStaff });
        using var quinto = await cliente.PostAsJsonAsync("/api/sesion", new { rol = "Staff", pin = "0000" });
        using var sexto = await cliente.PostAsJsonAsync("/api/sesion", new { rol = "Staff", pin = "0000" });

        Assert.Equal(HttpStatusCode.NoContent, correcto.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, quinto.StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, sexto.StatusCode);
    }

    [Fact]
    public async Task M3_X_Forwarded_For_se_acepta_desde_la_red_de_Docker()
    {
        await using var detrasDeCaddy = new FabricaDeJuego { IpRemota = System.Net.IPAddress.Parse("172.18.0.5") };
        try
        {
            using var cliente = detrasDeCaddy.ClienteSinCookies();
            for (var i = 0; i < 6; i++)
            {
                using var solicitud = new HttpRequestMessage(HttpMethod.Post, "/api/sesion")
                {
                    Content = JsonContent.Create(new { rol = "Staff", pin = "0000" }),
                };
                // Cada intento viene de otro celular según Caddy: ninguno llega a 5 fallos.
                solicitud.Headers.Add("X-Forwarded-For", $"192.168.1.{10 + i}");
                using var respuesta = await cliente.SendAsync(solicitud);
                Assert.Equal(HttpStatusCode.Unauthorized, respuesta.StatusCode);
            }
        }
        finally
        {
            await detrasDeCaddy.DisposeAsync();
            detrasDeCaddy.BorrarCarpeta();
        }
    }

    [Fact]
    public async Task A6_X_Forwarded_For_se_ignora_si_no_viene_de_un_proxy_conocido()
    {
        using var cliente = _fabrica.ClienteSinCookies();
        for (var i = 0; i < 5; i++)
        {
            using var solicitud = new HttpRequestMessage(HttpMethod.Post, "/api/sesion")
            {
                Content = JsonContent.Create(new { rol = "Staff", pin = "0000" }),
            };
            // Si se creyera este header, cada intento contaría para otra IP y nunca llegaría el 429.
            solicitud.Headers.Add("X-Forwarded-For", $"10.9.8.{i}");
            using var fallo = await cliente.SendAsync(solicitud);
        }

        using var otra = new HttpRequestMessage(HttpMethod.Post, "/api/sesion")
        {
            Content = JsonContent.Create(new { rol = "Staff", pin = "0000" }),
        };
        otra.Headers.Add("X-Forwarded-For", "10.9.8.200");
        using var sexto = await cliente.SendAsync(otra);

        Assert.Equal(HttpStatusCode.TooManyRequests, sexto.StatusCode);
    }

    private static async Task<HttpResponseMessage> PedirSesionAsync(HttpClient cliente, string rol, string pin, string ipCliente)
    {
        using var solicitud = new HttpRequestMessage(HttpMethod.Post, "/api/sesion") { Content = JsonContent.Create(new { rol, pin }) };
        solicitud.Headers.Add("X-Forwarded-For", ipCliente);
        return await cliente.SendAsync(solicitud);
    }

    [Fact]
    public async Task M2_el_limite_global_por_rol_bloquea_aunque_cada_intento_venga_de_otra_IP()
    {
        await using var detrasDeCaddy = new FabricaDeJuego { IpRemota = System.Net.IPAddress.Parse("172.18.0.5") };
        try
        {
            using var cliente = detrasDeCaddy.ClienteSinCookies();
            for (var i = 0; i < LimitesDePin.FallosPorRol; i++)
            {
                using var fallo = await PedirSesionAsync(cliente, "Staff", "0000", $"192.168.{i / 200}.{i % 200 + 1}");
                Assert.Equal(HttpStatusCode.Unauthorized, fallo.StatusCode);
            }

            // Una IP nueva, con el PIN correcto: el rol ya está agotado.
            using var bloqueado = await PedirSesionAsync(cliente, "Staff", FabricaDeJuego.PinStaff, "10.0.0.1");
            Assert.Equal(HttpStatusCode.TooManyRequests, bloqueado.StatusCode);
            Assert.True(bloqueado.Headers.Contains("Retry-After"));

            // El otro rol no se ve afectado.
            using var presentador = await PedirSesionAsync(cliente, "Presentador", FabricaDeJuego.PinPresentador, "10.0.0.2");
            Assert.Equal(HttpStatusCode.NoContent, presentador.StatusCode);
        }
        finally
        {
            await detrasDeCaddy.DisposeAsync();
            detrasDeCaddy.BorrarCarpeta();
        }
    }

    [Fact]
    public async Task M2_un_PIN_correcto_no_gasta_el_limite_global_del_rol()
    {
        await using var detrasDeCaddy = new FabricaDeJuego { IpRemota = System.Net.IPAddress.Parse("172.18.0.5") };
        try
        {
            using var cliente = detrasDeCaddy.ClienteSinCookies();
            for (var i = 0; i < LimitesDePin.FallosPorRol + 5; i++)
            {
                using var correcto = await PedirSesionAsync(cliente, "Staff", FabricaDeJuego.PinStaff, $"192.168.1.{i + 1}");
                Assert.Equal(HttpStatusCode.NoContent, correcto.StatusCode);
            }
        }
        finally
        {
            await detrasDeCaddy.DisposeAsync();
            detrasDeCaddy.BorrarCarpeta();
        }
    }

    [Fact]
    public void M2_el_limite_global_se_libera_al_pasar_la_ventana()
    {
        var reloj = new RelojManual();
        var limitador = new LimitadorDePin(reloj, LimitesDePin.FallosPorRol, LimitesDePin.VentanaPorRol);
        for (var i = 0; i < LimitesDePin.FallosPorRol; i++)
        {
            Assert.NotNull(limitador.IntentarConsumir("Staff", out _));
        }

        Assert.Null(limitador.IntentarConsumir("Staff", out var espera));
        Assert.Equal(LimitesDePin.VentanaPorRol, espera);

        reloj.Avanzar(LimitesDePin.VentanaPorRol);
        Assert.NotNull(limitador.IntentarConsumir("Staff", out _));
    }

    [Fact]
    public async Task M8_cambiar_el_PIN_invalida_la_sesion_abierta()
    {
        var carpeta = Path.Combine(Path.GetTempPath(), "ccd-pruebas-" + Guid.NewGuid().ToString("N"));
        var antes = new FabricaDeJuego(carpeta);
        string cookie;
        try
        {
            cookie = await antes.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
            Assert.Equal(HttpStatusCode.Created, (await CrearPartidaConAsync(antes, cookie)).StatusCode);
        }
        finally
        {
            await antes.DisposeAsync();
        }

        // Reinicio con el mismo PIN: la sesión sigue valiendo (las llaves están en la carpeta).
        var mismo = new FabricaDeJuego(carpeta);
        try
        {
            Assert.Equal(HttpStatusCode.Created, (await CrearPartidaConAsync(mismo, cookie)).StatusCode);
        }
        finally
        {
            await mismo.DisposeAsync();
        }

        // Reinicio con otro PIN: la misma cookie ya no vale.
        var cambiado = new FabricaDeJuego(carpeta) { PinDeStaff = "7777" };
        try
        {
            Assert.Equal(HttpStatusCode.Unauthorized, (await CrearPartidaConAsync(cambiado, cookie)).StatusCode);
            var nueva = await cambiado.IniciarSesionAsync(Rol.Staff, "7777");
            Assert.Equal(HttpStatusCode.Created, (await CrearPartidaConAsync(cambiado, nueva)).StatusCode);
        }
        finally
        {
            await cambiado.DisposeAsync();
            cambiado.BorrarCarpeta();
        }
    }

    private static async Task<HttpResponseMessage> CrearPartidaConAsync(FabricaDeJuego fabrica, string cookie)
    {
        using var cliente = fabrica.ClienteSinCookies();
        using var solicitud = new HttpRequestMessage(HttpMethod.Post, "/api/partidas")
        {
            Content = JsonContent.Create(new
            {
                equipoA = new { nombre = "A", integrantes = new[] { "Luis" } },
                equipoB = new { nombre = "B", integrantes = new[] { "Ana" } },
            }),
        };
        solicitud.Headers.Add("Cookie", cookie);
        return await cliente.SendAsync(solicitud);
    }

    private sealed class RelojManual : TimeProvider
    {
        private DateTimeOffset _ahora = new(2026, 12, 24, 20, 0, 0, TimeSpan.Zero);

        public override DateTimeOffset GetUtcNow() => _ahora;

        public void Avanzar(TimeSpan t) => _ahora += t;
    }

    [Fact]
    public async Task Crear_partida_pide_sesion_de_staff()
    {
        using var cliente = _fabrica.ClienteSinCookies();
        using var anonimo = await cliente.PostAsJsonAsync("/api/partidas", new { });
        Assert.Equal(HttpStatusCode.Unauthorized, anonimo.StatusCode);

        var presentador = await _fabrica.IniciarSesionAsync(Rol.Presentador, FabricaDeJuego.PinPresentador);
        using var solicitud = new HttpRequestMessage(HttpMethod.Post, "/api/partidas") { Content = JsonContent.Create(new { }) };
        solicitud.Headers.Add("Cookie", presentador);
        using var prohibido = await cliente.SendAsync(solicitud);
        Assert.Equal(HttpStatusCode.Forbidden, prohibido.StatusCode);
    }

    [Fact]
    public async Task Crear_partida_valida_los_equipos()
    {
        var staff = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        using var cliente = _fabrica.ClienteSinCookies();
        using var solicitud = new HttpRequestMessage(HttpMethod.Post, "/api/partidas")
        {
            Content = JsonContent.Create(new { equipoA = new { nombre = " ", integrantes = Array.Empty<string>() } }),
        };
        solicitud.Headers.Add("Cookie", staff);

        using var respuesta = await cliente.SendAsync(solicitud);

        Assert.Equal(HttpStatusCode.BadRequest, respuesta.StatusCode);
    }

    [Fact]
    public async Task Crear_partida_acepta_equipos_sin_integrantes()
    {
        var staff = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        using var cliente = _fabrica.ClienteSinCookies();
        using var solicitud = new HttpRequestMessage(HttpMethod.Post, "/api/partidas")
        {
            Content = JsonContent.Create(new
            {
                equipoA = new { nombre = "A", integrantes = Array.Empty<string>() },
                equipoB = new { nombre = "B" },
            }),
        };
        solicitud.Headers.Add("Cookie", staff);

        using var respuesta = await cliente.SendAsync(solicitud);

        Assert.Equal(HttpStatusCode.Created, respuesta.StatusCode);
    }

    [Fact]
    public async Task Partida_actual_es_404_sin_partidas_y_luego_la_mas_reciente()
    {
        using var cliente = _fabrica.ClienteSinCookies();
        using (var vacia = await cliente.GetAsync("/api/partida/actual"))
        {
            Assert.Equal(HttpStatusCode.NotFound, vacia.StatusCode);
        }

        var staff = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        await _fabrica.CrearPartidaAsync(staff);
        await Task.Delay(5);
        var segunda = await _fabrica.CrearPartidaAsync(staff);

        var actual = await cliente.GetFromJsonAsync<JsonElement>("/api/partida/actual");
        Assert.Equal(segunda, actual.GetProperty("partidaId").GetString());
    }

    [Fact]
    public async Task A12_ops_sin_clave_o_con_clave_incorrecta_da_401()
    {
        using var cliente = _fabrica.ClienteSinCookies();
        using var sinClave = await cliente.GetAsync("/ops/estado");
        using var solicitud = new HttpRequestMessage(HttpMethod.Post, "/ops/respaldo");
        solicitud.Headers.Add("X-Ops-Clave", "otra");
        using var incorrecta = await cliente.SendAsync(solicitud);

        Assert.Equal(HttpStatusCode.Unauthorized, sinClave.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, incorrecta.StatusCode);
    }

    [Fact]
    public async Task Ops_estado_lista_las_partidas_activas()
    {
        var staff = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        var id = await _fabrica.CrearPartidaAsync(staff);
        using var cliente = _fabrica.ClienteSinCookies();
        cliente.DefaultRequestHeaders.Add("X-Ops-Clave", FabricaDeJuego.ClaveOps);

        var estado = await cliente.GetFromJsonAsync<JsonElement>("/ops/estado");

        Assert.Equal([id], estado.GetProperty("partidasActivas").EnumerateArray().Select(e => e.GetString()));
    }

    [Fact]
    public async Task ADR_0006_respaldo_VACUUM_INTO_produce_una_base_integra_y_conserva_10()
    {
        var staff = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        await _fabrica.CrearPartidaAsync(staff);
        using var cliente = _fabrica.ClienteSinCookies();
        cliente.DefaultRequestHeaders.Add("X-Ops-Clave", FabricaDeJuego.ClaveOps);

        string archivo = "";
        for (var i = 0; i < 12; i++)
        {
            using var respuesta = await cliente.PostAsync("/ops/respaldo", null);
            respuesta.EnsureSuccessStatusCode();
            archivo = (await respuesta.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("archivo").GetString()!;
            await Task.Delay(2);
        }

        Assert.True(File.Exists(archivo));
        Assert.Equal(10, Directory.GetFiles(_fabrica.CarpetaRespaldos, "juego-*.db").Length);
        await using var conexion = new SqliteConnection($"Data Source={archivo};Mode=ReadOnly;Pooling=False");
        await conexion.OpenAsync();
        await using var comando = conexion.CreateCommand();
        comando.CommandText = "PRAGMA integrity_check; ";
        Assert.Equal("ok", await comando.ExecuteScalarAsync());
        comando.CommandText = "SELECT COUNT(*) FROM Partidas";
        Assert.Equal(1L, await comando.ExecuteScalarAsync());
    }

    [Fact]
    public async Task ADR_0006_cada_conexion_abre_con_WAL_busy_timeout_y_synchronous_NORMAL()
    {
        _ = _fabrica.Server;
        var fabricaDb = _fabrica.Services.GetRequiredService<IDbContextFactory<JuegoDbContext>>();
        await using var db = await fabricaDb.CreateDbContextAsync();
        // Se abre por EF (como en la app) para que corra el interceptor; abrir la DbConnection a mano lo salta.
        await db.Database.OpenConnectionAsync();
        var conexion = db.Database.GetDbConnection();

        async Task<object?> Pragma(string nombre)
        {
            await using var c = conexion.CreateCommand();
            c.CommandText = "PRAGMA " + nombre;
            return await c.ExecuteScalarAsync();
        }

        Assert.Equal("wal", await Pragma("journal_mode"));
        Assert.Equal(5000L, await Pragma("busy_timeout"));
        Assert.Equal(1L, await Pragma("synchronous"));
    }

    [Fact]
    public async Task Rutas_desconocidas_de_api_dan_404_y_no_la_app()
    {
        using var cliente = _fabrica.ClienteSinCookies();
        using var respuesta = await cliente.GetAsync("/api/no-existe");
        Assert.Equal(HttpStatusCode.NotFound, respuesta.StatusCode);
    }

    public async Task DisposeAsync()
    {
        await _fabrica.DisposeAsync();
        _fabrica.BorrarCarpeta();
    }

    public void Dispose() => _fabrica.Dispose();
}


