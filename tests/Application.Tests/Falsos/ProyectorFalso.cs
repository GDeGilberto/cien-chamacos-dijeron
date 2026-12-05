using CienChamacos.Domain;

namespace CienChamacos.Pruebas.Falsos;

/// <summary>Proyector de mentira: el tablero no recibe texto ni puntos sin revelar.</summary>
public sealed class ProyectorFalso : IProyector
{
    public VistaTablero Tablero(EstadoPartida estado) =>
        new(Comun(estado), Pregunta(estado), Casillas(estado, todo: false), null);

    public VistaStaff Staff(EstadoPartida estado) =>
        new(Comun(estado), Pregunta(estado), Casillas(estado, todo: true), ["MarcarX", "Revelar"], false, null, null);

    public VistaPresentador Presentador(EstadoPartida estado) =>
        new(Comun(estado), Pregunta(estado), Casillas(estado, todo: true), "Di esto", null);

    private static VistaComun Comun(EstadoPartida e) => new(
        e.PartidaId,
        e.Fase,
        e.Ronda == 0 ? null : new RondaVista(e.Ronda, 4, 1),
        new EquipoVista(e.Config.A.Nombre, e.Marcador.A, e.EnControl == Equipo.A, null),
        new EquipoVista(e.Config.B.Nombre, e.Marcador.B, e.EnControl == Equipo.B, null),
        e.Banco,
        e.Xs,
        null,
        e.Pausa?.Tipo,
        e.Ganador,
        null,
        e.TurnoId);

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
