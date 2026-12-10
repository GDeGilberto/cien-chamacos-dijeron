using CienChamacos.Domain;

namespace CienChamacos.Pruebas.Falsos;

/// <summary>Proyector de mentira: el tablero no recibe texto ni puntos sin revelar.</summary>
public sealed class ProyectorFalso : IProyector
{
    public VistaTablero Tablero(EstadoPartida estado, DateTimeOffset ahora) =>
        new(Comun(estado), Pregunta(estado), Casillas(estado, todo: false), null, null);

    public VistaStaff Staff(EstadoPartida estado, DateTimeOffset ahora) =>
        Construir<VistaStaff>(Comun(estado), Pregunta(estado), Casillas(estado, todo: true), new[] { "MarcarX", "Revelar" }, false, null, null);

    /// <summary>
    /// Construye la vista con su constructor más largo y deja vacíos los parámetros que este proyector no conoce.
    /// Así el proyector falso sigue compilando cuando el motor real agrega campos a las vistas (p. ej. preguntasLibres).
    /// </summary>
    private static T Construir<T>(params object?[] conocidos)
    {
        var constructor = typeof(T).GetConstructors().OrderByDescending(c => c.GetParameters().Length).First();
        var argumentos = constructor.GetParameters()
            .Select((p, i) => i < conocidos.Length ? conocidos[i] : Vacio(p.ParameterType))
            .ToArray();
        return (T)constructor.Invoke(argumentos);
    }

    private static object? Vacio(Type tipo)
    {
        if (tipo.IsGenericType && tipo.GetGenericTypeDefinition() == typeof(IReadOnlyList<>))
        {
            return Array.CreateInstance(tipo.GetGenericArguments()[0], 0);
        }

        return tipo.IsValueType ? Activator.CreateInstance(tipo) : null;
    }

    public VistaPresentador Presentador(EstadoPartida estado, DateTimeOffset ahora) =>
        new(Comun(estado), Pregunta(estado), Casillas(estado, todo: true), "Di esto", null);

    private static VistaComun Comun(EstadoPartida e) => new(
        e.PartidaId,
        e.Fase,
        e.Ronda == 0 ? null : new RondaVista(e.Ronda, 4, 1),
        new EquipoVista(e.Config.A.Nombre, e.Marcador.A, e.EnControl == Equipo.A, null, e.Config.AvatarDe(Equipo.A), e.Config.ColorDe(Equipo.A)),
        new EquipoVista(e.Config.B.Nombre, e.Marcador.B, e.EnControl == Equipo.B, null, e.Config.AvatarDe(Equipo.B), e.Config.ColorDe(Equipo.B)),
        e.Banco,
        e.Xs,
        null,
        e.Pausa?.Tipo,
        e.Ganador,
        null,
        e.TurnoId,
        null,
        e.ModoManual,
        null,
        0,
        []);

    private static PreguntaVista? Pregunta(EstadoPartida e) =>
        e.Pregunta is { } p ? new PreguntaVista(p.Categoria, p.Texto) : null;

    private static List<CasillaVista> Casillas(EstadoPartida e, bool todo) =>
        e.Pregunta?.Respuestas
            .Select(r =>
            {
                var visible = todo || e.Reveladas.Contains(r.Numero);
                return new CasillaVista(r.Numero, e.Reveladas.Contains(r.Numero), visible ? r.Texto : null, visible ? r.Puntos : null);
            })
            .ToList() ?? [];
}
