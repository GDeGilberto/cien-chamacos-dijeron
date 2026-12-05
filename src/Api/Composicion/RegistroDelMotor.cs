using CienChamacos.Domain;

namespace CienChamacos.Api.Composicion;

/// <summary>
/// ÚNICO lugar donde se elige el motor y el proyector del Domain.
/// Usa <c>CienChamacos.Domain.Motor</c> y <c>CienChamacos.Domain.Proyector</c> si existen; si no, la única
/// implementación concreta de la interfaz en el ensamblado del Domain. Mientras no haya ninguna, registra
/// un sustituto que falla con un mensaje claro (la app arranca, pero no se puede crear una partida).
/// </summary>
internal static class RegistroDelMotor
{
    public const string MotorPreferido = "CienChamacos.Domain.Motor";
    public const string ProyectorPreferido = "CienChamacos.Domain.Proyector";

    public static IServiceCollection AddMotorDelJuego(this IServiceCollection services)
    {
        services.AddSingleton(typeof(IMotor), BuscarImplementacion<IMotor>(MotorPreferido) ?? typeof(MotorNoDisponible));
        services.AddSingleton(typeof(IProyector), BuscarImplementacion<IProyector>(ProyectorPreferido) ?? typeof(ProyectorNoDisponible));
        return services;
    }

    internal static Type? BuscarImplementacion<T>(string nombrePreferido)
    {
        var interfaz = typeof(T);
        var preferido = interfaz.Assembly.GetType(nombrePreferido);
        if (preferido is { IsClass: true, IsAbstract: false } && interfaz.IsAssignableFrom(preferido))
        {
            return preferido;
        }

        var candidatos = interfaz.Assembly.GetTypes()
            .Where(t => t is { IsClass: true, IsAbstract: false } && interfaz.IsAssignableFrom(t))
            .ToList();
        return candidatos.Count == 1 ? candidatos[0] : null;
    }

    private const string Falta = "El motor del juego aún no está en src/Domain (se espera " + MotorPreferido + " y " + ProyectorPreferido + ").";

    private sealed class MotorNoDisponible : IMotor
    {
        public EstadoPartida Crear(string partidaId, ConfigPartida config, IReadOnlyList<Pregunta> preguntas) => throw new InvalidOperationException(Falta);

        public Decision Decidir(EstadoPartida estado, Comando comando, DateTimeOffset ahora) => throw new InvalidOperationException(Falta);

        public EstadoPartida Aplicar(EstadoPartida estado, EventoJuego evento) => throw new InvalidOperationException(Falta);

        public Decision Recuperar(EstadoPartida estado, DateTimeOffset ahora) => throw new InvalidOperationException(Falta);
    }

    private sealed class ProyectorNoDisponible : IProyector
    {
        public VistaTablero Tablero(EstadoPartida estado, DateTimeOffset ahora) => throw new InvalidOperationException(Falta);

        public VistaStaff Staff(EstadoPartida estado, DateTimeOffset ahora) => throw new InvalidOperationException(Falta);

        public VistaPresentador Presentador(EstadoPartida estado, DateTimeOffset ahora) => throw new InvalidOperationException(Falta);
    }
}
