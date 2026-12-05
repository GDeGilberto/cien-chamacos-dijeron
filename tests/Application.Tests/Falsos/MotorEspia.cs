using CienChamacos.Domain;

namespace CienChamacos.Pruebas.Falsos;

/// <summary>Envuelve al <see cref="MotorFalso"/>: cuenta llamadas y puede fallar a propósito.</summary>
public sealed class MotorEspia : IMotor
{
    private readonly MotorFalso _motor = new();

    public int Decisiones { get; private set; }

    public int Creaciones { get; private set; }

    public bool FallarAlDecidir { get; set; }

    public bool FallarAlRecuperar { get; set; }

    public EstadoPartida Crear(string partidaId, ConfigPartida config, IReadOnlyList<Pregunta> preguntas)
    {
        Creaciones++;
        return _motor.Crear(partidaId, config, preguntas);
    }

    public Decision Decidir(EstadoPartida estado, Comando comando, DateTimeOffset ahora)
    {
        Decisiones++;
        return FallarAlDecidir ? throw new InvalidOperationException("error del motor (simulado)") : _motor.Decidir(estado, comando, ahora);
    }

    public EstadoPartida Aplicar(EstadoPartida estado, EventoJuego evento) => _motor.Aplicar(estado, evento);

    public Decision Recuperar(EstadoPartida estado, DateTimeOffset ahora) =>
        FallarAlRecuperar ? throw new InvalidOperationException("error al recuperar (simulado)") : _motor.Recuperar(estado, ahora);
}
