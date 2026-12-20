using System.Net.Http.Json;
using System.Text.RegularExpressions;
using CienChamacos.Api.Cuentas;
using CienChamacos.Api.Operacion;
using CienChamacos.Application;
using CienChamacos.Domain;
using CienChamacos.Infrastructure.Persistencia;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace CienChamacos.Api.Tests;

/// <summary>R-DAT-01 y R-DAT-02: lo que prometen los términos y la privacidad. Las partidas de sala terminadas se borran a los 30 días
/// sin actividad; las cuentas sin rol, a los 365 sin entrar y 30 después de avisarles por correo.</summary>
public sealed partial class RetencionDeDatosTests : IAsyncLifetime, IDisposable
{
    private const string Contrasena = "Clave12345";
    private readonly CorreoFalso _correo = new();
    private readonly FabricaDeJuego _fabrica;

    public RetencionDeDatosTests()
    {
        _fabrica = new FabricaDeJuego
        {
            UsarMotorReal = true,
            ServiciosExtra = s =>
            {
                s.RemoveAll<ICorreo>();
                s.AddSingleton<ICorreo>(_correo);
            },
        };
    }

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync() => await _fabrica.DisposeAsync();

    public void Dispose()
    {
        _fabrica.Dispose();
        _fabrica.BorrarCarpeta();
    }

    private IDbContextFactory<JuegoDbContext> Fabrica => _fabrica.Services.GetRequiredService<IDbContextFactory<JuegoDbContext>>();

    private Task RevisarAsync() => _fabrica.Services.GetRequiredService<RetencionDeDatos>().RevisarAsync(default);

    // ---------- partidas (R-DAT-01) ----------

    [Fact]
    public async Task R_DAT_01_borra_la_partida_de_sala_terminada_con_mas_de_30_dias_y_su_log()
    {
        var vieja = await PartidaTerminadaAsync("ana", dias: 31);
        var reciente = await PartidaTerminadaAsync("beto", dias: 29);

        await RevisarAsync();

        await using var db = await Fabrica.CreateDbContextAsync();
        Assert.False(await db.Partidas.AnyAsync(p => p.Id == vieja));
        Assert.False(await db.Eventos.AnyAsync(e => e.PartidaId == vieja));
        Assert.True(await db.Partidas.AnyAsync(p => p.Id == reciente));
        Assert.True(await db.Eventos.AnyAsync(e => e.PartidaId == reciente));
    }

    [Fact]
    public async Task R_DAT_01_no_toca_una_partida_en_curso_aunque_sea_vieja_ni_la_del_modo_en_casa()
    {
        var sala = await _fabrica.Services.GetRequiredService<ServicioDeSalas>().AbrirAsync("ana", "Posada", default);
        var enCurso = await _fabrica.CrearPartidaAsync(await EntrarAsync(sala.CodigoArbitro));
        var casa = await _fabrica.CrearPartidaAsync(await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff));
        var servicio = _fabrica.Services.GetRequiredService<IServicioDePartidas>();
        Assert.True((await servicio.EnviarAsync(casa, new TerminarPartida { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default)).Aceptado);
        await EnvejecerAsync(enCurso, dias: 90);
        await EnvejecerAsync(casa, dias: 90);

        await RevisarAsync();

        await using var db = await Fabrica.CreateDbContextAsync();
        Assert.True(await db.Partidas.AnyAsync(p => p.Id == enCurso));
        Assert.True(await db.Partidas.AnyAsync(p => p.Id == casa));
    }

    // ---------- cuentas (R-DAT-02) ----------

    [Fact]
    public async Task R_DAT_02_entrar_marca_el_ultimo_acceso()
    {
        await CuentaAsync("ana@correo.com");

        var cuenta = await LeerAsync("ana@correo.com");

        Assert.NotNull(cuenta.UltimoAccesoEpochMs);
        Assert.InRange(cuenta.UltimoAccesoEpochMs!.Value, DateTimeOffset.UtcNow.AddMinutes(-2).ToUnixTimeMilliseconds(), DateTimeOffset.UtcNow.AddMinutes(1).ToUnixTimeMilliseconds());
    }

    [Fact]
    public async Task R_DAT_02_las_cuentas_sin_fecha_de_acceso_se_marcan_con_hoy_y_no_se_borran()
    {
        await CuentaAsync("ana@correo.com");
        await FijarAsync("ana@correo.com", ultimoAcceso: null, aviso: null);

        await RevisarAsync();

        var cuenta = await LeerAsync("ana@correo.com");
        Assert.NotNull(cuenta.UltimoAccesoEpochMs);
        Assert.Null(cuenta.AvisoDeBorradoEpochMs);
    }

    [Fact]
    public async Task R_DAT_02_a_los_335_dias_sin_entrar_se_avisa_por_correo_una_sola_vez_y_a_los_300_no()
    {
        await CuentaAsync("ana@correo.com");
        await CuentaAsync("beto@correo.com");
        await FijarAsync("ana@correo.com", ultimoAcceso: Dias(-336), aviso: null);
        await FijarAsync("beto@correo.com", ultimoAcceso: Dias(-300), aviso: null);
        var antes = _correo.Enviados.Count;

        await RevisarAsync();
        await RevisarAsync();

        var avisos = _correo.Enviados.Skip(antes).ToList();
        Assert.Single(avisos);
        Assert.Equal("ana@correo.com", avisos[0].Para);
        Assert.Contains("se borrará", avisos[0].Texto, StringComparison.Ordinal);
        Assert.NotNull((await LeerAsync("ana@correo.com")).AvisoDeBorradoEpochMs);
        Assert.Null((await LeerAsync("beto@correo.com")).AvisoDeBorradoEpochMs);
    }

    [Fact]
    public async Task R_DAT_02_se_borra_solo_pasado_el_aviso_y_el_ano()
    {
        await CuentaAsync("ana@correo.com");
        await CuentaAsync("beto@correo.com");
        await CuentaAsync("carla@correo.com");
        await FijarAsync("ana@correo.com", ultimoAcceso: Dias(-366), aviso: Dias(-31));
        await FijarAsync("beto@correo.com", ultimoAcceso: Dias(-366), aviso: Dias(-10)); // avisado hace poco: aún tiene tiempo
        await FijarAsync("carla@correo.com", ultimoAcceso: Dias(-366), aviso: null);    // sin aviso no se borra (primero se le avisa)

        await RevisarAsync();

        await using var db = await Fabrica.CreateDbContextAsync();
        Assert.False(await db.Users.AnyAsync(u => u.Email == "ana@correo.com"));
        Assert.True(await db.Users.AnyAsync(u => u.Email == "beto@correo.com"));
        Assert.True(await db.Users.AnyAsync(u => u.Email == "carla@correo.com"));
        Assert.Contains(await db.Auditoria.ToListAsync(), a => a.Accion == "borrar-cuenta-inactiva" && a.Objetivo == "ana@correo.com" && a.ActorCuentaId is null);
    }

    [Fact]
    public async Task R_DAT_02_nunca_borra_cuentas_con_rol_de_administracion()
    {
        await CuentaAsync("admin@correo.com");
        await FijarAsync("admin@correo.com", ultimoAcceso: Dias(-900), aviso: Dias(-400), rol: RolDeCuenta.Admin);

        await RevisarAsync();

        Assert.NotNull(await LeerAsync("admin@correo.com"));
    }

    [Fact]
    public async Task R_DAT_02_entrar_de_nuevo_cancela_el_aviso()
    {
        await CuentaAsync("ana@correo.com");
        await FijarAsync("ana@correo.com", ultimoAcceso: Dias(-340), aviso: Dias(-5));

        using var cliente = _fabrica.CreateDefaultClient();
        (await cliente.PostAsJsonAsync("/api/cuentas/entrar", new { correo = "ana@correo.com", contrasena = Contrasena })).EnsureSuccessStatusCode();
        await RevisarAsync();

        var cuenta = await LeerAsync("ana@correo.com");
        Assert.Null(cuenta.AvisoDeBorradoEpochMs);
        Assert.True(cuenta.UltimoAccesoEpochMs > Dias(-1));
    }

    // ---------- cuentas que nunca confirmaron ----------

    [Fact]
    public async Task Una_cuenta_que_nunca_confirmo_se_borra_a_las_48_horas_y_las_demas_no()
    {
        await SinConfirmarAsync("ana@correo.com");
        await SinConfirmarAsync("beto@correo.com");
        await CuentaAsync("carla@correo.com");
        await FijarAsync("ana@correo.com", ultimoAcceso: Horas(-49), aviso: null);
        await FijarAsync("beto@correo.com", ultimoAcceso: Horas(-47), aviso: null);   // aún tiene tiempo de confirmar
        await FijarAsync("carla@correo.com", ultimoAcceso: Horas(-49), aviso: null);  // confirmada: no es de este borrado

        await RevisarAsync();

        await using var db = await Fabrica.CreateDbContextAsync();
        Assert.False(await db.Users.AnyAsync(u => u.Email == "ana@correo.com"));
        Assert.False(await db.CodigosDeCuenta.AnyAsync(c => !db.Users.Any(u => u.Id == c.CuentaId)));
        Assert.True(await db.Users.AnyAsync(u => u.Email == "beto@correo.com"));
        Assert.True(await db.Users.AnyAsync(u => u.Email == "carla@correo.com"));
    }

    [Fact]
    public async Task Registrarse_otra_vez_sin_confirmar_reinicia_las_48_horas()
    {
        await SinConfirmarAsync("ana@correo.com");
        await FijarAsync("ana@correo.com", ultimoAcceso: Horas(-49), aviso: null);

        await SinConfirmarAsync("ana@correo.com");
        await RevisarAsync();

        Assert.True((await LeerAsync("ana@correo.com")).UltimoAccesoEpochMs > Horas(-1));
    }

    // ---------- ayudas ----------

    private static long Horas(int horas) => DateTimeOffset.UtcNow.AddHours(horas).ToUnixTimeMilliseconds();

    private async Task SinConfirmarAsync(string correo)
    {
        using var c = _fabrica.CreateDefaultClient();
        (await c.PostAsJsonAsync("/api/cuentas", new { terminos = ServicioDeCuentas.VersionDeTerminos, nombre = "Ana", correo, contrasena = Contrasena })).Dispose();
    }

    private static long Dias(int dias) => DateTimeOffset.UtcNow.AddDays(dias).ToUnixTimeMilliseconds();

    private async Task<string> CuentaAsync(string correo)
    {
        using var c = _fabrica.CreateDefaultClient();
        (await c.PostAsJsonAsync("/api/cuentas", new { terminos = ServicioDeCuentas.VersionDeTerminos, nombre = "Ana", correo, contrasena = Contrasena })).Dispose();
        using var confirma = await c.PostAsJsonAsync("/api/cuentas/confirmar", new { correo, codigo = _correo.UltimoCodigo(correo) });
        confirma.EnsureSuccessStatusCode();
        return confirma.Headers.GetValues("Set-Cookie").Single().Split(';')[0];
    }

    private async Task<Cuenta> LeerAsync(string correo)
    {
        await using var db = await Fabrica.CreateDbContextAsync();
        return await db.Users.AsNoTracking().SingleAsync(u => u.Email == correo);
    }

    private async Task FijarAsync(string correo, long? ultimoAcceso, long? aviso, RolDeCuenta rol = RolDeCuenta.Ninguno)
    {
        await using var db = await Fabrica.CreateDbContextAsync();
        await db.Users.Where(u => u.Email == correo).ExecuteUpdateAsync(c => c
            .SetProperty(u => u.UltimoAccesoEpochMs, ultimoAcceso)
            .SetProperty(u => u.AvisoDeBorradoEpochMs, aviso)
            .SetProperty(u => u.Rol, rol));
    }

    private async Task<string> EntrarAsync(string codigo)
    {
        using var cliente = _fabrica.ClienteSinCookies();
        using var respuesta = await cliente.PostAsJsonAsync("/api/sesion/codigo", new { codigo });
        respuesta.EnsureSuccessStatusCode();
        return respuesta.Headers.GetValues("Set-Cookie").Single(c => c.StartsWith("cc_sesion=", StringComparison.Ordinal)).Split(';')[0];
    }

    /// <summary>Una partida de la sala de ese dueño, terminada y movida al pasado.</summary>
    private async Task<string> PartidaTerminadaAsync(string dueno, int dias)
    {
        var sala = await _fabrica.Services.GetRequiredService<ServicioDeSalas>().AbrirAsync(dueno, "Posada", default);
        var id = await _fabrica.CrearPartidaAsync(await EntrarAsync(sala.CodigoArbitro));
        var servicio = _fabrica.Services.GetRequiredService<IServicioDePartidas>();
        Assert.True((await servicio.EnviarAsync(id, new TerminarPartida { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default)).Aceptado);
        await EnvejecerAsync(id, dias);
        return id;
    }

    private async Task EnvejecerAsync(string partidaId, int dias)
    {
        var ms = (long)TimeSpan.FromDays(dias).TotalMilliseconds;
        await using var db = await Fabrica.CreateDbContextAsync();
        await db.Partidas.Where(p => p.Id == partidaId).ExecuteUpdateAsync(c => c.SetProperty(p => p.CreadaEpochMs, p => p.CreadaEpochMs - ms));
        await db.Eventos.Where(e => e.PartidaId == partidaId).ExecuteUpdateAsync(c => c.SetProperty(e => e.EnEpochMs, e => e.EnEpochMs - ms));
    }

    private sealed partial class CorreoFalso : ICorreo
    {
        public bool Disponible => true;

        public List<(string Para, string Texto)> Enviados { get; } = [];

        public Task EnviarAsync(string para, string asunto, string texto, CancellationToken ct)
        {
            Enviados.Add((para, texto));
            return Task.CompletedTask;
        }

        public string UltimoCodigo(string para) =>
            Codigo().Match(Enviados.Last(e => e.Para == para).Texto).Groups[1].Value;

        [GeneratedRegex(@"(\d{6})")]
        private static partial Regex Codigo();
    }
}
