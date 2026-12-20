using System.Net;
using CienChamacos.Api.Administracion;
using CienChamacos.Api.Cuentas;
using CienChamacos.Api.Musica;
using CienChamacos.Api.Operacion;
using CienChamacos.Api.Partidas;
using CienChamacos.Api.Preguntas;
using CienChamacos.Api.Salas;
using CienChamacos.Api.Seguridad;
using CienChamacos.Api.Sesion;
using CienChamacos.Api.TiempoReal;
using CienChamacos.Application;
using CienChamacos.Domain;
using CienChamacos.Infrastructure;
using CienChamacos.Infrastructure.Persistencia;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.StaticFiles;
using Microsoft.Extensions.Options;

namespace CienChamacos.Api.Composicion;

internal static class ServiciosDelJuego
{
    public static IServiceCollection AddJuego(this IServiceCollection services, IConfiguration configuracion)
    {
        services.AddInfraestructura(configuracion);
        // Los nombres del .env (docs/06-contratos.md) valen si no está la clave Juego:*.
        services.PostConfigure<OpcionesDelJuego>(o =>
        {
            o.PinStaff = Primero(o.PinStaff, configuracion["PIN_STAFF"]);
            o.PinPresentador = Primero(o.PinPresentador, configuracion["PIN_PRESENTADOR"]);
            o.OpsClave = Primero(o.OpsClave, configuracion["OPS_CLAVE"]);
        });

        services.AddMotorDelJuego();
        services.AddSingleton<ServicioDePartidas>();
        services.AddSingleton<IServicioDePartidas>(sp => sp.GetRequiredService<ServicioDePartidas>());
        services.AddSingleton(sp => new VigilanteDeConexiones(
            sp.GetRequiredService<IServicioDePartidas>(),
            sp.GetRequiredService<TimeProvider>(),
            sp.GetRequiredService<ILogger<VigilanteDeConexiones>>())
        {
            Gracia = TimeSpan.FromSeconds(sp.GetRequiredService<IOptions<OpcionesDelJuego>>().Value.GraciaStaffSegundos),
        });
        services.AddSingleton<PublicadorSignalR>();
        services.AddSingleton<IPublicadorDeVistas>(sp => sp.GetRequiredService<PublicadorSignalR>());
        services.AddSingleton<CatalogoDeComandos>();
        services.AddSingleton<LimitesDePin>();
        services.AddSingleton<VinculosDeProyector>();
        services.AddSingleton<SesionesCerradas>();
        services.AddSingleton<SesionesDesplazadas>();
        services.AddSingleton<ConexionesDeSala>();
        services.AddSingleton<TitularesDeSala>();
        services.AddSingleton<TurnoDeCreacion>();
        services.AddSingleton<CaducidadDePartidas>();
        services.AddSingleton<Metricas>();
        services.AddSingleton<IProtectorDeCodigos, ProtectorDeCodigos>();
        services.AddSingleton<ServicioDeSalas>();
        services.AddIdentityCore<Cuenta>(o =>
            {
                o.User.RequireUniqueEmail = true;
                o.Password.RequiredLength = 8;
                o.Password.RequireDigit = true;
                o.Password.RequireLowercase = false;
                o.Password.RequireUppercase = true;
                o.Password.RequireNonAlphanumeric = false;
                o.Lockout.AllowedForNewUsers = true;
                o.Lockout.MaxFailedAccessAttempts = 5;
                o.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(15);
            })
            .AddEntityFrameworkStores<JuegoDbContext>();
        services.AddScoped<ServicioDeCuentas>();
        services.AddScoped<ServicioDeAuditoria>();
        services.AddScoped<ServicioDeUsuarios>();
        services.AddHostedService<ArranqueDelJuego>();
        services.AddHostedService<RespaldoProgramado>();
        services.AddSingleton<RetencionDeDatos>();
        services.AddHostedService(sp => sp.GetRequiredService<RetencionDeDatos>());
        services.AddHostedService(sp => sp.GetRequiredService<CaducidadDePartidas>()); // después de recuperar

        services.AddSingleton<LimitesDelHub>();
        services.AddSignalR().AddJsonProtocol(o => JsonJuego.Configurar(o.PayloadSerializerOptions));
        services.AddOptions<HubOptions>().Configure<IOptions<OpcionesDelJuego>>((hub, o) =>
        {
            hub.MaximumReceiveMessageSize = o.Value.TamanoMaximoDeMensaje;
            hub.AddFilter<LimitesDelHub>();
        });
        services.ConfigureHttpJsonOptions(o => JsonJuego.Configurar(o.SerializerOptions));
        services.AddProblemDetails();

        var juego = configuracion.GetSection(OpcionesDelJuego.Seccion);
        services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
            .AddCookie(o =>
            {
                o.Cookie.Name = EndpointsDeSesion.Cookie;
                o.Cookie.HttpOnly = true;
                o.Cookie.SameSite = SameSiteMode.Strict;
                // HTTP en la LAN del evento (D13); con HTTPS se activa Juego:CookieSegura (08-seguridad.md).
                o.Cookie.SecurePolicy = juego.GetValue<bool>(nameof(OpcionesDelJuego.CookieSegura))
                    ? CookieSecurePolicy.Always
                    : CookieSecurePolicy.SameAsRequest;
                o.ExpireTimeSpan = TimeSpan.FromHours(12);
                o.SlidingExpiration = true;
                o.Events.OnValidatePrincipal = EndpointsDeSesion.ValidarHuellaAsync;
                o.Events.OnRedirectToLogin = c => Estado(c.Response, StatusCodes.Status401Unauthorized);
                o.Events.OnRedirectToAccessDenied = c => Estado(c.Response, StatusCodes.Status403Forbidden);
            });
        services.AddAuthorizationBuilder()
            .AddPolicy(Cuentas.EndpointsDeCuentas.PoliticaDeCuenta, p => p.RequireAssertion(c => c.User.FindFirst(Cuentas.EndpointsDeCuentas.ClaimCuenta) is not null))
            .AddPolicy(EndpointsDePartidas.PoliticaStaff, p => p.RequireRole(nameof(Rol.Staff)))
            .AddPolicy(EndpointsDePartidas.PoliticaServidor, p => p.RequireRole(nameof(Rol.Staff))
                .RequireAssertion(c => c.User.SalaId() is null))
            .AgregarPoliticasDeAdministracion();
        services.AddScoped<Microsoft.AspNetCore.Authorization.IAuthorizationHandler, ManejadorDeRol>();

        // Las llaves firman la cookie: en el volumen, para que la sesión del staff sobreviva a un reinicio.
        var llaves = juego[nameof(OpcionesDelJuego.CarpetaLlaves)];
        var proteccion = services.AddDataProtection().SetApplicationName("CienChamacos");
        if (!string.IsNullOrEmpty(llaves))
        {
            proteccion.PersistKeysToFileSystem(new DirectoryInfo(llaves));
        }

        // A6: X-Forwarded-For solo desde los proxies conocidos (Caddy).
        services.Configure<ForwardedHeadersOptions>(o =>
        {
            o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
            foreach (var ip in juego.GetSection(nameof(OpcionesDelJuego.ProxiesConocidos)).Get<string[]>() ?? [])
            {
                o.KnownProxies.Add(IPAddress.Parse(ip));
            }

            // M3: también la subred del proxy (Caddy en otro contenedor cambia de IP al recrearse).
            var redes = juego[nameof(OpcionesDelJuego.RedesDeProxy)] ?? OpcionesDelJuego.RedesDeDocker;
            foreach (var red in redes.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            {
                o.KnownIPNetworks.Add(System.Net.IPNetwork.Parse(red));
            }
        });
        return services;
    }

    /// <summary>
    /// Tipos de contenido de los archivos estáticos. ASP.NET no conoce <c>.opus</c> y, sin tipo, no lo sirve: la ruta caía en
    /// <c>index.html</c> y la canción por defecto (<c>/musica/deck-the-halls.opus</c>) no sonaba.
    /// </summary>
    public static FileExtensionContentTypeProvider TiposDeContenido()
    {
        var tipos = new FileExtensionContentTypeProvider();
        tipos.Mappings[".opus"] = "audio/ogg";
        return tipos;
    }

    public static WebApplication UseJuego(this WebApplication app)
    {
        // Solo cuenta X-Forwarded-For de los proxies y subredes conocidos (A6); de cualquier otro se ignora.
        app.UseForwardedHeaders();

        app.UseExceptionHandler();
        app.UseMiddleware<ValidacionDeOrigen>();
        app.UseDefaultFiles();
        app.UseStaticFiles(new StaticFileOptions { ContentTypeProvider = TiposDeContenido() });
        app.UseAuthentication();
        app.UseAuthorization();

        app.MapOperacion();
        app.MapSesion();
        app.MapInvitaciones();
        app.MapSalaDeCuenta();
        app.MapCuentas();
        app.MapAdministracion();
        app.MapSesionesActivas();
        app.MapVinculos();
        app.MapPartidas();
        app.MapPreguntas();
        app.MapMusica();
        app.MapHub<HubDeJuego>(HubDeJuego.Ruta);

        // La app Angular (wwwroot) maneja sus rutas; lo que no existe en /api, /ops y /hub es 404.
        app.MapFallback("/api/{**resto}", () => Results.NotFound());
        app.MapFallback("/ops/{**resto}", () => Results.NotFound());
        app.MapFallback("/hub/{**resto}", () => Results.NotFound());
        app.MapFallbackToFile("index.html");
        return app;
    }

    private static string Primero(string valor, string? alterno) =>
        string.IsNullOrEmpty(valor) ? alterno ?? "" : valor;

    private static Task Estado(HttpResponse respuesta, int codigo)
    {
        respuesta.StatusCode = codigo;
        return Task.CompletedTask;
    }
}


