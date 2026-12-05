using System.Collections.Immutable;
using CienChamacos.Domain;

namespace CienChamacos.Pruebas.Falsos;

// Motor de mentira para probar la aplicación sin el motor real (lo escribe otro equipo en src/Domain).
// Reglas mínimas: EmpezarPartida pasa a Control; MarcarX suma una X; Revelar destapa; YaRepeti arranca
// el reloj "turno"; Pausar/Reanudar; TerminarPartida. Valida turnoId y la pausa.

public sealed record PartidaEmpezadaFalsa : EventoJuego;

public sealed record XMarcadaFalsa : EventoJuego;

public sealed record RespuestaReveladaFalsa(int Numero) : EventoJuego;

public sealed record RelojIniciadoFalso(string TimerId, int Generacion, DateTimeOffset Vence) : EventoJuego;

public sealed record RelojVencioFalso(string TimerId) : EventoJuego;

public sealed record PausadaFalsa(TipoPausa Tipo) : EventoJuego;

public sealed record ReanudadaFalsa : EventoJuego;

public sealed record TerminadaFalsa : EventoJuego;

public sealed class MotorFalso : IMotor
{
    public const string RelojTurno = "turno";

    public EstadoPartida Crear(string partidaId, ConfigPartida config, IReadOnlyList<Pregunta> preguntas) =>
        new() { PartidaId = partidaId, Config = config, Preguntas = [.. preguntas] };

    public Decision Decidir(EstadoPartida estado, Comando comando, DateTimeOffset ahora)
    {
        if (comando.TurnoId is { } turno && turno != estado.TurnoId)
        {
            return Decision.Rechazar(CodigoRechazo.TurnoObsoleto, "Esa acción ya no aplica");
        }

        if (estado.Terminal || (estado.Pausa is not null && comando is not (Reanudar or TerminarPartida)))
        {
            return Decision.Rechazar(CodigoRechazo.EstadoInvalido, "Esa acción ya no aplica");
        }

        return comando switch
        {
            EmpezarPartida when estado.Fase == Fase.Preparando => Eventos(new PartidaEmpezadaFalsa { En = ahora }),
            MarcarX when estado.Fase == Fase.Control => Eventos(new XMarcadaFalsa { En = ahora }),
            Revelar r when estado.Fase == Fase.Control => RevelarRespuesta(estado, r, ahora),
            YaRepeti when estado.Fase == Fase.Control => IniciarReloj(estado, ahora),
            RelojVencido rv => estado.Reloj is { } reloj && reloj.TimerId == rv.TimerId && reloj.Generacion == rv.Generacion
                ? Eventos(new RelojVencioFalso(rv.TimerId) { En = ahora })
                : new Decision([], [], null),
            Pausar => new Decision(
                [new PausadaFalsa(comando.Rol == Rol.Sistema ? TipoPausa.Sistema : TipoPausa.Operativa) { En = ahora }],
                Cancelar(estado),
                null),
            Reanudar when estado.Pausa is not null => Eventos(new ReanudadaFalsa { En = ahora }),
            TerminarPartida => new Decision([new TerminadaFalsa { En = ahora }], Cancelar(estado), null),
            _ => Decision.Rechazar(CodigoRechazo.EstadoInvalido, "Esa acción ya no aplica"),
        };
    }

    public EstadoPartida Aplicar(EstadoPartida estado, EventoJuego evento)
    {
        var nuevo = evento switch
        {
            PartidaEmpezadaFalsa => estado with
            {
                Fase = Fase.Control,
                Ronda = 1,
                Pregunta = estado.Preguntas.FirstOrDefault(),
                EnControl = Equipo.A,
                TurnoId = estado.TurnoId + 1,
            },
            XMarcadaFalsa => estado with { Xs = estado.Xs + 1, TurnoId = estado.TurnoId + 1 },
            RespuestaReveladaFalsa r => estado with
            {
                Reveladas = estado.Reveladas.Add(r.Numero),
                Banco = estado.Banco + estado.Pregunta!.Respuestas.Single(x => x.Numero == r.Numero).Puntos,
                TurnoId = estado.TurnoId + 1,
            },
            RelojIniciadoFalso r => estado with
            {
                Reloj = new RelojActivo(r.TimerId, r.Generacion, TipoReloj.Turno, r.Vence, false),
            },
            RelojVencioFalso => estado with { Reloj = null },
            PausadaFalsa p => estado with { Pausa = new PausaActiva(p.Tipo, estado.Reloj, null), Reloj = null },
            ReanudadaFalsa => estado with { Pausa = null },
            TerminadaFalsa => estado with { Fase = Fase.Abandonada, Reloj = null },
            _ => throw new InvalidOperationException($"Evento desconocido {evento.GetType().Name}"),
        };
        return nuevo with { Version = estado.Version + 1 };
    }

    public Decision Recuperar(EstadoPartida estado, DateTimeOffset ahora) =>
        estado.Terminal || estado.Pausa?.Tipo == TipoPausa.Recuperada
            ? new Decision([], [], null)
            : new Decision([new PausadaFalsa(TipoPausa.Recuperada) { En = ahora }], Cancelar(estado), null);

    private static Decision Eventos(params EventoJuego[] eventos) => new(eventos, [], null);

    private static Decision RevelarRespuesta(EstadoPartida estado, Revelar revelar, DateTimeOffset ahora)
    {
        var existe = estado.Pregunta?.Respuestas.Any(r => r.Numero == revelar.Numero) == true;
        return existe && !estado.Reveladas.Contains(revelar.Numero)
            ? Eventos(new RespuestaReveladaFalsa(revelar.Numero) { En = ahora })
            : Decision.Rechazar(CodigoRechazo.DatosInvalidos, "Revisa los datos");
    }

    private static Decision IniciarReloj(EstadoPartida estado, DateTimeOffset ahora)
    {
        var generacion = (estado.Reloj?.Generacion ?? 0) + 1;
        var vence = ahora + estado.Config.Tiempos.Turno;
        return new Decision(
            [new RelojIniciadoFalso(RelojTurno, generacion, vence) { En = ahora }],
            [new OrdenReloj(RelojTurno, generacion, vence)],
            null);
    }

    private static ImmutableList<OrdenReloj> Cancelar(EstadoPartida estado) =>
        estado.Reloj is { } reloj ? [new OrdenReloj(reloj.TimerId, reloj.Generacion, null)] : [];
}
