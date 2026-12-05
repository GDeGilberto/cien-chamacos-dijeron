namespace CienChamacos.Domain;

/// <summary>
/// Acumula lo que produce un comando. Cada evento se aplica en cuanto se emite, así los pasos
/// siguientes leen el estado ya cambiado y se cumple por construcción
/// <c>Decidir(s, c).Eventos.Aggregate(s, Aplicar) == nuevo estado</c>.
/// </summary>
internal sealed class Salida(Motor motor, EstadoPartida estado, Guid? commandId, DateTimeOffset ahora)
{
    private readonly List<EventoJuego> eventos = [];
    private readonly List<OrdenReloj> relojes = [];

    public EstadoPartida Estado { get; private set; } = estado;

    public DateTimeOffset Ahora { get; } = ahora;

    public void Emitir(EventoJuego evento)
    {
        var sellado = evento with { En = Ahora, CommandId = commandId };
        Estado = motor.Aplicar(Estado, sellado);
        eventos.Add(sellado);
    }

    public void Ordenar(OrdenReloj orden) => relojes.Add(orden);

    /// <summary>Arranca un R5 o un R10. En modo manual no se programa nada (R-GEN-04).</summary>
    public void IniciarReloj(TipoReloj tipo, TimeSpan duracion)
    {
        CancelarReloj();
        if (Estado.ModoManual)
        {
            return;
        }

        var id = tipo == TipoReloj.Robo ? Motor.R10 : Motor.R5;
        var generacion = Estado.GeneracionReloj + 1;
        var vence = Ahora + duracion;
        Emitir(new RelojIniciado { En = Ahora, TimerId = id, Generacion = generacion, Tipo = tipo, Vence = vence });
        Ordenar(new OrdenReloj(id, generacion, vence));
    }

    /// <summary>Cancela el reloj en curso, si hay (R-DSH-03).</summary>
    public void CancelarReloj()
    {
        if (Estado.Reloj is { } r)
        {
            Emitir(new RelojCancelado { En = Ahora, TimerId = r.TimerId, Generacion = r.Generacion });
            Ordenar(new OrdenReloj(r.TimerId, r.Generacion, null));
        }
    }

    /// <summary>Marca el inicio de una acción deshacible del dueño (R-DSH-01).</summary>
    public void Accion(string descripcion) => Emitir(new AccionRegistrada { En = Ahora, Descripcion = descripcion });

    public Decision Decision() => new(eventos, relojes, null);
}
