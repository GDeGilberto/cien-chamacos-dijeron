using CienChamacos.Api.Sesion;
using CienChamacos.Api.TiempoReal;
using CienChamacos.Domain;
using CienChamacos.Infrastructure;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Options;

namespace CienChamacos.Api.Salas;

/// <summary>Cómo quedó una petición para entrar a un rol ocupado.</summary>
internal enum ResultadoDeEntrada
{
    Permitida,
    Rechazada,
    Vencida,
    Cancelada,
}

/// <summary>R-SAL-13: en cada sala hay un solo celular como árbitro y uno como presentador. Quien llega a un rol ocupado pide
/// entrar: el que ya está decide con «No permitir» o «Dejar entrar» y, si no responde en el plazo (15 s), entra el nuevo y el
/// anterior sale. El mismo celular (misma <c>instancia</c>) que reconecta o recarga entra sin preguntar. Vive en memoria.</summary>
internal sealed class TitularesDeSala(
    TimeProvider tiempo,
    IHubContext<HubDeJuego> hub,
    ConexionesDeSala conexiones,
    SesionesDesplazadas desplazadas,
    IOptions<OpcionesDelJuego> opciones)
{
    public const string EventoSolicitud = "SolicitudDeEntrada";
    public const string EventoSolicitudCancelada = "SolicitudCancelada";
    public const string EventoResuelta = "EntradaResuelta";
    public const string EventoDesplazado = "Desplazado";
    public const string MotivoCedio = "Cedio";
    public const string MotivoOrganizador = "Organizador";

    /// <summary>Tope de tomas de control por sala y rol (R-SAL-14): evita rebotar al titular en bucle.</summary>
    private const int TomasPorMinuto = 3;

    private readonly Lock _candado = new();
    private readonly Dictionary<(string SalaId, Rol Rol), Puesto> _puestos = [];
    private readonly Dictionary<(string SalaId, Rol Rol), Queue<DateTimeOffset>> _tomas = [];

    private TimeSpan Gracia => TimeSpan.FromSeconds(Math.Max(0, opciones.Value.GraciaDeTitularSegundos));

    private TimeSpan DuracionNoMolestar => TimeSpan.FromSeconds(Math.Max(1, opciones.Value.NoMolestarSegundos));

    private TimeSpan Plazo => TimeSpan.FromSeconds(Math.Max(1, opciones.Value.PlazoDeEntradaSegundos));

    /// <summary>Entra si el rol está libre o ya es de este mismo celular. Devuelve la conexión anterior de ese celular (para cortarla)
    /// o <c>null</c>; <c>Entra == false</c> si lo tiene otro celular. <c>Desalojado</c>: este celular lo sacó el organizador y mientras
    /// él tenga el puesto no vuelve a pedir entrar.</summary>
    public (bool Entra, string? Anterior, bool Desalojado) Intentar(string salaId, Rol rol, string conexionId, string instancia, string? sesion = null)
    {
        lock (_candado)
        {
            var clave = (salaId, rol);
            if (_puestos.TryGetValue(clave, out var delOrganizador) && Bloquea(delOrganizador, instancia))
            {
                return (false, null, true);
            }

            if (!_puestos.TryGetValue(clave, out var puesto) || puesto.ConexionId is null)
            {
                // Se cayó hace un instante y su lugar sigue guardado para él: otro celular tiene que esperar.
                if (puesto is { Instancia: { } reservado } && reservado != instancia && EnGracia(puesto))
                {
                    return (false, null, false);
                }

                if (puesto?.Pendiente is { } esperaba)
                {
                    // Volvió el de antes mientras otro esperaba su lugar: el que esperaba se queda fuera.
                    esperaba.Cts.Cancel();
                    puesto.Pendiente = null;
                    _ = hub.Clients.Client(esperaba.ConexionId).SendAsync(EventoResuelta, new { resultado = nameof(ResultadoDeEntrada.Rechazada) });
                }

                // Si el lugar era de otra sesión (se cayó y ya pasó su gracia, o su espera venció), esa sesión ya no es la titular.
                MarcarDesplazada(rol, puesto?.Sesion, sesion);
                _puestos[clave] = new Puesto { ConexionId = conexionId, Instancia = instancia, Sesion = sesion };
                return (true, null, false);
            }

            if (puesto.ConexionId == conexionId || puesto.Instancia == instancia)
            {
                var anterior = puesto.ConexionId == conexionId ? null : puesto.ConexionId;
                if (puesto.ConexionId != conexionId)
                {
                    puesto.NoMolestarHasta = null; // R-SAL-16: otra conexión (recarga) empieza sin «No molestar», igual que su pantalla
                }

                puesto.ConexionId = conexionId;
                puesto.Instancia = instancia;
                puesto.Sesion = sesion ?? puesto.Sesion;
                return (true, anterior, false);
            }

            return (false, null, false);
        }
    }

    /// <summary>El dueño de la cuenta toma el rol sin permiso del titular (R-SAL-14). Quien ocupaba el rol sale avisado (<c>Desplazado</c>
    /// con motivo «Organizador») y se corta; si alguien esperaba entrar, su espera termina («Desplazada», o «Permitida» si era el propio
    /// dueño). Un titular caído en su gracia pierde su lugar guardado. <c>false</c>: se pasó del tope de tomas por minuto.</summary>
    public async Task<bool> TomarAsync(string salaId, Rol rol, string conexionId, string instancia, string? sesion = null)
    {
        string? anterior = null;
        string? mismoCelular = null;
        Pendiente? esperaba = null;
        lock (_candado)
        {
            var clave = (salaId, rol);
            var ahora = tiempo.GetUtcNow();
            if (!_tomas.TryGetValue(clave, out var recientes))
            {
                recientes = [];
                _tomas[clave] = recientes;
            }

            while (recientes.Count > 0 && ahora - recientes.Peek() >= TimeSpan.FromMinutes(1))
            {
                recientes.Dequeue();
            }

            _puestos.TryGetValue(clave, out var puesto);
            var yaEsSuyo = puesto is { ConexionId: not null } && (puesto.ConexionId == conexionId || puesto.Instancia == instancia);
            if (!yaEsSuyo && recientes.Count >= TomasPorMinuto)
            {
                return false;
            }

            if (puesto is null)
            {
                _puestos[clave] = new Puesto { ConexionId = conexionId, Instancia = instancia, Sesion = sesion };
                recientes.Enqueue(ahora);
                return true;
            }

            esperaba = puesto.Pendiente;
            puesto.Pendiente = null;
            esperaba?.Cts.Cancel();

            if (yaEsSuyo)
            {
                // Es su mismo celular (quizá otra conexión): no hay a quién sacar, solo se corta en silencio su conexión anterior.
                mismoCelular = puesto.ConexionId == conexionId ? null : puesto.ConexionId;
            }
            else
            {
                anterior = puesto.ConexionId;
                if (puesto.Instancia is { } sacado && sacado != instancia)
                {
                    puesto.Desalojados.Add(sacado);
                }

                recientes.Enqueue(ahora);
            }

            puesto.Desalojados.Remove(instancia);
            puesto.NoMolestarHasta = null;
            MarcarDesplazada(rol, puesto.Sesion, sesion);
            puesto.ConexionId = conexionId;
            puesto.Instancia = instancia;
            puesto.Sesion = sesion;
            puesto.ReservadoHasta = null;
        }

        if (esperaba is not null && esperaba.ConexionId != conexionId)
        {
            var resultado = esperaba.Instancia == instancia ? nameof(ResultadoDeEntrada.Permitida) : "Desplazada";
            await hub.Clients.Client(esperaba.ConexionId).SendAsync(EventoResuelta, new { resultado });
        }

        if (mismoCelular is not null)
        {
            conexiones.CortarConexion(mismoCelular);
        }

        if (anterior is not null && anterior != conexionId)
        {
            await DesalojarAsync(anterior, rol, MotivoOrganizador);
        }

        return true;
    }

    /// <summary>¿Esta conexión es hoy la titular de ese rol en la sala? Una conexión desplazada deja de serlo en el mismo instante,
    /// aunque su corte (unos 300 ms después) aún no haya ocurrido; así no puede mandar comandos en ese rato.</summary>
    public bool EsTitular(string salaId, Rol rol, string conexionId)
    {
        lock (_candado)
        {
            return _puestos.TryGetValue((salaId, rol), out var puesto) && puesto.ConexionId == conexionId;
        }
    }

    /// <summary>R-SAL-16: el titular activa o apaga el «No molestar» de su rol. Dura <c>NoMolestarSegundos</c> (10 min). <c>Ok == false</c>:
    /// esta conexión ya no es la titular. <c>Hasta</c>: cuándo termina, o <c>null</c> si quedó apagado.</summary>
    public (bool Ok, DateTimeOffset? Hasta) NoMolestar(string salaId, Rol rol, string conexionId, bool activo)
    {
        lock (_candado)
        {
            if (!_puestos.TryGetValue((salaId, rol), out var puesto) || puesto.ConexionId != conexionId)
            {
                return (false, null);
            }

            puesto.NoMolestarHasta = activo ? tiempo.GetUtcNow() + DuracionNoMolestar : null;
            return (true, puesto.NoMolestarHasta);
        }
    }

    /// <summary>Un celular pide entrar a un rol ocupado: se le avisa al que lo tiene y corre el plazo.
    /// <c>Estado</c>: «Esperando», «Libre» (ya puede entrar), «Ocupado» (otro ya está esperando) o «Desalojado» (lo sacó el organizador).</summary>
    public async Task<(string Estado, DateTimeOffset? Vence)> PedirAsync(string salaId, Rol rol, string conexionId, string instancia, string? sesion = null)
    {
        Pendiente pendiente;
        string titular;
        lock (_candado)
        {
            var clave = (salaId, rol);
            if (!_puestos.TryGetValue(clave, out var puesto) || puesto.Instancia == instancia)
            {
                return ("Libre", null);
            }

            if (Bloquea(puesto, instancia))
            {
                return ("Desalojado", null);
            }

            if (puesto.Pendiente is { } existente)
            {
                return existente.ConexionId == conexionId ? ("Esperando", existente.Vence) : ("Ocupado", null);
            }

            if (puesto.ConexionId is null)
            {
                // Nadie conectado, pero el lugar sigue guardado para el que se cayó: espera a que se acabe esa gracia (nadie recibe aviso).
                if (!EnGracia(puesto))
                {
                    return ("Libre", null);
                }

                var enGracia = new Pendiente(conexionId, instancia, puesto.ReservadoHasta!.Value, new CancellationTokenSource(), sesion);
                puesto.Pendiente = enGracia;
                _ = EsperarAsync(clave, enGracia);
                return ("Esperando", enGracia.Vence);
            }

            if (puesto.ConexionId is not { } actual || actual == conexionId)
            {
                return ("Libre", null);
            }

            if (puesto.NoMolestarHasta is { } noMolestar && noMolestar > tiempo.GetUtcNow())
            {
                // R-SAL-16: el titular pidió no ser molestado; no se le avisa y quien pide ve cuándo puede volver a intentarlo.
                return ("NoAtiende", noMolestar);
            }

            pendiente = new Pendiente(conexionId, instancia, tiempo.GetUtcNow() + Plazo, new CancellationTokenSource(), sesion);
            puesto.Pendiente = pendiente;
            titular = actual;
            _ = EsperarAsync(clave, pendiente);
        }

        await hub.Clients.Client(titular).SendAsync(EventoSolicitud, new { rol = rol.ToString(), vence = pendiente.Vence });
        return ("Esperando", pendiente.Vence);
    }

    /// <summary>Lo que contesta el celular que ya está: dejar entrar o no.</summary>
    public async Task<bool> ResponderAsync(string titularConexionId, bool permitir)
    {
        (string SalaId, Rol Rol)? clave = null;
        Pendiente? pendiente = null;
        lock (_candado)
        {
            foreach (var (k, p) in _puestos)
            {
                if (p.ConexionId == titularConexionId && p.Pendiente is { } pe)
                {
                    clave = k;
                    pendiente = pe;
                    break;
                }
            }
        }

        if (clave is null || pendiente is null)
        {
            return false;
        }

        await ResolverAsync(clave.Value, pendiente, permitir ? ResultadoDeEntrada.Permitida : ResultadoDeEntrada.Rechazada);
        return true;
    }

    /// <summary>El que esperaba se arrepintió: el aviso del que ya estaba desaparece.</summary>
    public async Task CancelarAsync(string conexionId)
    {
        string? titular = null;
        lock (_candado)
        {
            foreach (var puesto in _puestos.Values)
            {
                if (puesto.Pendiente is { } espera && espera.ConexionId == conexionId)
                {
                    espera.Cts.Cancel();
                    puesto.Pendiente = null;
                    titular = puesto.ConexionId;
                }
            }
        }

        if (titular is not null)
        {
            await hub.Clients.Client(titular).SendAsync(EventoSolicitudCancelada, new { });
        }
    }

    /// <summary>Se cayó una conexión: si era la del que ocupa el rol, queda libre (y si alguien esperaba, entra); si era
    /// la de quien esperaba, se cancela la petición.</summary>
    public async Task ConexionCerradaAsync(string conexionId)
    {
        var promovido = new List<((string SalaId, Rol Rol), Pendiente)>();
        var avisar = new List<string>();
        lock (_candado)
        {
            foreach (var (clave, puesto) in _puestos.ToArray())
            {
                if (puesto.Pendiente is { } espera0 && espera0.ConexionId == conexionId)
                {
                    espera0.Cts.Cancel();
                    puesto.Pendiente = null;
                    if (puesto.ConexionId is { } titular)
                    {
                        avisar.Add(titular);
                    }
                }

                if (puesto.ConexionId == conexionId)
                {
                    puesto.ConexionId = null;
                    puesto.NoMolestarHasta = null; // R-SAL-16: se reinicia si el titular sale
                    if (puesto.Pendiente is { } espera)
                    {
                        // Ya había alguien esperando: entra sin más espera y el lugar no se guarda.
                        puesto.Instancia = null;
                        promovido.Add((clave, espera));
                    }
                    else
                    {
                        // Se guarda su lugar un rato: una caída de red o una llamada no debe regalarlo.
                        puesto.ReservadoHasta = tiempo.GetUtcNow() + Gracia;
                    }
                }

                if (puesto.ConexionId is null && puesto.Pendiente is null && !EnGracia(puesto))
                {
                    _puestos.Remove(clave);
                }
            }
        }

        foreach (var titular in avisar)
        {
            await hub.Clients.Client(titular).SendAsync(EventoSolicitudCancelada, new { });
        }

        foreach (var (clave, espera) in promovido)
        {
            // El que ocupaba el rol ya no está: el que esperaba entra sin que haga falta el plazo.
            await ResolverAsync(clave, espera, ResultadoDeEntrada.Vencida);
        }
    }

    /// <summary>R-SAL-14: la sesión de árbitro que deja el puesto ya no es la titular (al tocar «Salir» no desvincula la pantalla grande);
    /// la que entra deja de contar como desplazada. Solo importa para el árbitro: la pantalla vinculada hereda su sesión.</summary>
    private void MarcarDesplazada(Rol rol, string? saliente, string? entrante)
    {
        if (rol != Rol.Staff)
        {
            return;
        }

        if (entrante is not null)
        {
            desplazadas.Quitar(entrante);
        }

        if (saliente is not null && saliente != entrante)
        {
            desplazadas.Agregar(saliente);
        }
    }

    /// <summary>Este celular lo sacó el organizador y el organizador aún tiene el puesto (conectado o en su gracia).</summary>
    private bool Bloquea(Puesto puesto, string instancia) =>
        puesto.Desalojados.Contains(instancia) && puesto.Instancia != instancia && (puesto.ConexionId is not null || EnGracia(puesto));

    private bool EnGracia(Puesto puesto) => puesto.ReservadoHasta is { } hasta && hasta > tiempo.GetUtcNow();

    private async Task EsperarAsync((string SalaId, Rol Rol) clave, Pendiente pendiente)
    {
        try
        {
            var falta = pendiente.Vence - tiempo.GetUtcNow();
            await Task.Delay(falta > TimeSpan.Zero ? falta : TimeSpan.Zero, tiempo, pendiente.Cts.Token);
        }
        catch (OperationCanceledException)
        {
            return;
        }

        await ResolverAsync(clave, pendiente, ResultadoDeEntrada.Vencida);
    }

    /// <summary>Un solo desenlace por petición: el primero gana (el que responde justo cuando vence, o la caída, no la repiten).</summary>
    private async Task ResolverAsync((string SalaId, Rol Rol) clave, Pendiente pendiente, ResultadoDeEntrada resultado)
    {
        string? anterior = null;
        lock (_candado)
        {
            if (!_puestos.TryGetValue(clave, out var puesto) || !ReferenceEquals(puesto.Pendiente, pendiente))
            {
                return;
            }

            puesto.Pendiente = null;
            pendiente.Cts.Cancel();
            if (resultado is ResultadoDeEntrada.Permitida or ResultadoDeEntrada.Vencida)
            {
                anterior = puesto.ConexionId;
                MarcarDesplazada(clave.Rol, puesto.Sesion, pendiente.Sesion);
                puesto.ConexionId = pendiente.ConexionId;
                puesto.Instancia = pendiente.Instancia;
                puesto.Sesion = pendiente.Sesion;
                puesto.ReservadoHasta = null;
                puesto.NoMolestarHasta = null;
            }
        }

        await hub.Clients.Client(pendiente.ConexionId).SendAsync(EventoResuelta, new { resultado = resultado.ToString() });
        if (anterior is not null && anterior != pendiente.ConexionId)
        {
            await DesalojarAsync(anterior, clave.Rol, MotivoCedio);
        }
    }

    /// <summary>Primero se le avisa al que sale y luego se corta su conexión; al reconectar tendrá que pedirlo (ya no es el titular).
    /// <paramref name="motivo"/>: «Cedio» (dejó entrar a otro o no contestó) u «Organizador» (el dueño de la cuenta tomó el control).</summary>
    private async Task DesalojarAsync(string conexionId, Rol rol, string motivo)
    {
        await hub.Clients.Client(conexionId).SendAsync(EventoDesplazado, new { rol = rol.ToString(), motivo });

        // Un instante después, para que le llegue el aviso (y su propia respuesta, si fue quien dijo «Dejar entrar»).
        _ = Task.Run(async () =>
        {
            await Task.Delay(TimeSpan.FromMilliseconds(300));
            conexiones.CortarConexion(conexionId);
        });
    }

    private sealed class Puesto
    {
        public string? ConexionId { get; set; }

        public string? Instancia { get; set; }

        /// <summary>La sesión (<c>ClaimSesion</c> de su cookie) del celular titular; la pantalla grande vinculada hereda la del árbitro.</summary>
        public string? Sesion { get; set; }

        /// <summary>Si se cayó el titular: hasta cuándo su lugar queda guardado para su celular.</summary>
        public DateTimeOffset? ReservadoHasta { get; set; }

        public Pendiente? Pendiente { get; set; }

        /// <summary>R-SAL-16: hasta cuándo el titular no quiere avisos de «alguien quiere entrar».</summary>
        public DateTimeOffset? NoMolestarHasta { get; set; }

        /// <summary>Celulares que el organizador sacó al tomar el control; no vuelven a pedir entrar mientras él conserve el puesto.</summary>
        public HashSet<string> Desalojados { get; } = [];
    }

    private sealed record Pendiente(string ConexionId, string Instancia, DateTimeOffset Vence, CancellationTokenSource Cts, string? Sesion = null);
}
