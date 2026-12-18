using CienChamacos.Application;
using CienChamacos.Infrastructure.Musica;
using CienChamacos.Infrastructure.Persistencia;
using CienChamacos.Infrastructure.Preguntas;
using CienChamacos.Infrastructure.Relojes;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;

namespace CienChamacos.Infrastructure;

public static class ServiciosDeInfraestructura
{
    public const string CadenaPorDefecto = "Data Source=/data/juego.db";

    /// <summary>SQLite, log de eventos, relojes, CSV de preguntas y respaldos.</summary>
    public static IServiceCollection AddInfraestructura(this IServiceCollection services, IConfiguration configuracion)
    {
        ArgumentNullException.ThrowIfNull(configuracion);
        services.Configure<OpcionesDelJuego>(configuracion.GetSection(OpcionesDelJuego.Seccion));
        services.TryAddSingleton(TimeProvider.System);

        var cadena = configuracion.GetConnectionString("Juego") ?? CadenaPorDefecto;
        CrearCarpetaDeLaBase(cadena);
        services.AddDbContextFactory<JuegoDbContext>(o => o.UseSqlite(cadena).AddInterceptors(new PragmasSqlite()));

        services.TryAddSingleton(SerializadorDeEventos.DelDominio());
        services.TryAddSingleton<IAzar>(AzarCriptografico.Instancia);
        services.AddSingleton<ILogDeEventos, LogDeEventosSqlite>();
        services.AddSingleton<IRepositorioDeSalas, SalasSqlite>();
        services.AddSingleton<ICorreo, Correo.CorreoBrevo>();
        services.AddHttpClient(Correo.CorreoBrevo.NombreCliente, c => c.Timeout = TimeSpan.FromSeconds(15));
        services.AddSingleton<IFuenteDePreguntas, FuenteDePreguntasCsv>();
        services.AddSingleton<BancoDePreguntas>();
        services.AddSingleton<ServicioDeRespaldos>();
        // D-49: el catálogo se valida al arrancar (si está mal, el servidor no arranca). El cliente HTTP de la descarga no sigue
        // redirecciones solo y no conecta a IPs privadas; las pruebas sustituyen su handler.
        services.AddSingleton(CatalogoDeMusica.Cargar());
        services.AddSingleton<ServicioDeMusica>();
        services.AddHttpClient(ServicioDeMusica.NombreCliente, c => c.Timeout = Timeout.InfiniteTimeSpan)
            .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler
            {
                AllowAutoRedirect = false,
                UseProxy = false,
                ConnectTimeout = TimeSpan.FromSeconds(15),
                ConnectCallback = ConexionSegura.ConectarAsync,
            });
        // El callback se resuelve al vencer: el servicio de partidas depende de los relojes, no al revés.
        services.AddSingleton<IProgramadorDeRelojes>(sp => new ProgramadorDeRelojes(
            sp.GetRequiredService<TimeProvider>(),
            (partidaId, comando) => sp.GetRequiredService<IServicioDePartidas>().EnviarAsync(partidaId, comando, CancellationToken.None),
            sp.GetRequiredService<ILogger<ProgramadorDeRelojes>>()));
        return services;
    }

    private static void CrearCarpetaDeLaBase(string cadena)
    {
        var archivo = new SqliteConnectionStringBuilder(cadena).DataSource;
        if (string.IsNullOrEmpty(archivo) || archivo == ":memory:")
        {
            return;
        }

        var carpeta = Path.GetDirectoryName(Path.GetFullPath(archivo));
        if (!string.IsNullOrEmpty(carpeta))
        {
            Directory.CreateDirectory(carpeta);
        }
    }
}
