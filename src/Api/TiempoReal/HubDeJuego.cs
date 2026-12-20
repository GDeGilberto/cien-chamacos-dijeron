using CienChamacos.Api.Administracion;
using CienChamacos.Api.Cuentas;
using CienChamacos.Api.Salas;
using CienChamacos.Api.Sesion;
using CienChamacos.Application;
using CienChamacos.Domain;
using CienChamacos.Infrastructure;
using CienChamacos.Infrastructure.Persistencia;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Options;

namespace CienChamacos.Api.TiempoReal;

/// <summary>
/// Hub <c>/hub/juego</c> (docs/06-contratos.md). Cada conexión se une a una partida con un rol;
/// staff y presentador necesitan la cookie de sesión de ese rol, el tablero no.
/// El rol con el que se mandan comandos es el de <see cref="Unirse"/>, que ya se validó contra la sesión.
/// </summary>
internal sealed partial class HubDeJuego(
    IServicioDePartidas servicio,
    ILogDeEventos log,
    PublicadorSignalR publicador,
    CatalogoDeComandos catalogo,
    VigilanteDeConexiones vigilante,
    IOptions<OpcionesDelJuego> opciones,
    ConexionesDeSala conexionesDeSala,
    TitularesDeSala titulares,
    ServicioDeSalas salas,
    ServicioDeCuentas cuentas,
    ServicioDeAuditoria auditoria,
    ILogger<HubDeJuego> logger) : Hub
{
    public const string Ruta = "/hub/juego";

    private const string ClavePartida = "partida";
    private const string ClaveRol = "rol";
    private const string ClaveEspectador = "espectador";

    public async Task<SobreVista> Unirse(string partidaId, Rol rol)
    {
        if (rol is not (Rol.Tablero or Rol.Staff or Rol.Presentador))
        {
            throw new HubException("NoPermitido: rol desconocido");
        }

        if (Leer(ClaveEspectador) is not null)
        {
            throw new HubException("NoPermitido: esta conexión solo mira");
        }

        if (rol != Rol.Tablero && Context.User?.IsInRole(rol.ToString()) != true)
        {
            throw new HubException($"NoPermitido: inicia sesión como {rol} con tu PIN");
        }

        if (rol == Rol.Tablero && !opciones.Value.TableroSinVinculo && !TieneSesion())
        {
            throw new HubException("NoPermitido: vincula esta pantalla con un árbitro");
        }

        // Cada sala ve solo lo suyo; sin sala (PIN o sin sesión) solo las partidas sin sala (R-SAL-06).
        var salaId = Context.User.SalaDeJuego();
        if (await log.SalaDeAsync(partidaId, Context.ConnectionAborted) != salaId)
        {
            throw new HubException("NoPermitido: esa partida es de otro juego");
        }

        if (!TieneSesion() && !await EsPartidaActualAsync(partidaId))
        {
            // M6: sin cookie solo se puede abrir la partida actual; así nadie obliga al servidor a
            // reconstruir partidas viejas desde el log.
            throw new HubException("NoPermitido: sin sesión solo puedes ver la partida actual");
        }

        var estado = await servicio.EstadoAsync(partidaId, Context.ConnectionAborted)
            ?? throw new HubException($"NoEncontrada: no existe la partida {partidaId}");

        // R-SAL-13: un solo árbitro y un solo presentador por sala (con PIN, sin sala, no aplica). El mismo celular reemplaza al suyo.
        if (rol is Rol.Staff or Rol.Presentador && salaId is not null)
        {
            var (entra, anterior, desalojado) = titulares.Intentar(salaId, rol, Context.ConnectionId, Instancia(), Sesion());
            if (desalojado)
            {
                throw new HubException("Desplazado: el organizador tomó el control");
            }

            if (!entra)
            {
                throw new HubException($"Ocupado: ya hay otro celular como {(rol == Rol.Staff ? "árbitro" : "presentador")}");
            }

            if (anterior is not null)
            {
                conexionesDeSala.CortarConexion(anterior);
            }
        }

        await SalirAsync();
        if (rol == Rol.Tablero && Context.User.SalaId() is { } salaDeLaPantalla)
        {
            await ReemplazarPantallasAnterioresAsync(salaDeLaPantalla);
        }

        if (Context.User.SalaId() is { } deSala && Context.User?.FindFirst(System.Security.Claims.ClaimTypes.Role)?.Value is { } rolDeSesion
            && Enum.TryParse<Rol>(rolDeSesion, out var rolCookie))
        {
            // La pantalla vinculada vale lo que valga el árbitro: se corta junto con él.
            conexionesDeSala.Registrar(Context, deSala, rolCookie == Rol.Tablero ? Rol.Staff : rolCookie, rol);
        }

        await Groups.AddToGroupAsync(Context.ConnectionId, PublicadorSignalR.Grupo(partidaId, rol), Context.ConnectionAborted);
        Context.Items[ClavePartida] = partidaId;
        Context.Items[ClaveRol] = rol;
        if (rol == Rol.Staff)
        {
            vigilante.StaffConectado(partidaId, Context.ConnectionId);
        }
        else if (rol == Rol.Tablero && publicador.TableroConectado(partidaId, Context.ConnectionId))
        {
            await PublicarAlStaffAsync(partidaId, estado);
        }

        // Después de entrar al grupo: si se publica algo más nuevo, también llega por el evento Vista.
        return publicador.VistaActual(partidaId, rol, estado);
    }

    /// <summary>R-SAL-15: en cada sala hay una sola pantalla grande. La que llega reemplaza a las anteriores: se les avisa
    /// (<c>Desplazado</c> con motivo «Pantalla», para que no vuelvan a entrar solas y se peleen el lugar) y un instante después se cortan.</summary>
    private async Task ReemplazarPantallasAnterioresAsync(string salaId)
    {
        var anteriores = conexionesDeSala.DeSala(salaId)
            .Where(c => c.Pantalla == Rol.Tablero && c.ConexionId != Context.ConnectionId)
            .Select(c => c.ConexionId)
            .ToList();
        foreach (var anterior in anteriores)
        {
            await Clients.Client(anterior).SendAsync(TitularesDeSala.EventoDesplazado, new { rol = nameof(Rol.Tablero), motivo = "Pantalla" });
        }

        if (anteriores.Count > 0)
        {
            // Un instante después, para que el aviso llegue antes del corte (igual que con los celulares).
            _ = Task.Run(async () =>
            {
                await Task.Delay(TimeSpan.FromMilliseconds(300));
                foreach (var anterior in anteriores)
                {
                    conexionesDeSala.CortarConexion(anterior);
                }
            });
        }
    }

    /// <summary>R-SAL-13: este celular quiere ser el árbitro o el presentador y ya hay otro. Se le avisa al que está; si no
    /// contesta en el plazo, entra este. El resultado llega por el evento <c>EntradaResuelta</c> y entonces vuelve a llamar a <see cref="Unirse"/>.</summary>
    public async Task<RespuestaDePedirEntrada> PedirEntrada(Rol rol)
    {
        if (rol is not (Rol.Staff or Rol.Presentador) || Context.User?.IsInRole(rol.ToString()) != true || Context.User.SalaDeJuego() is not { } salaId)
        {
            throw new HubException("NoPermitido: no puedes pedir entrar a ese rol");
        }

        // Si se corta el código de la sala, esta conexión (aunque aún no se haya unido) se corta con él.
        conexionesDeSala.Registrar(Context, salaId, rol);
        var (estado, vence) = await titulares.PedirAsync(salaId, rol, Context.ConnectionId, Instancia(), Sesion());
        var puedeTomar = estado is not ("Libre" or "Desalojado") && await PuedeTomarAsync(salaId);
        return new RespuestaDePedirEntrada(estado, vence, puedeTomar);
    }

    /// <summary>R-SAL-16: el árbitro o el presentador activa o apaga «No molestar 10 min»: mientras dura, quien pide entrar a su rol
    /// recibe <c>NoAtiende</c> y a él no se le avisa. El dueño de la cuenta y la administración siguen pudiendo tomar el control.</summary>
    public RespuestaDeNoMolestar NoMolestar(Rol rol, bool activo)
    {
        if (rol is not (Rol.Staff or Rol.Presentador) || Context.User?.IsInRole(rol.ToString()) != true || Context.User.SalaDeJuego() is not { } salaId)
        {
            throw new HubException("NoPermitido: no puedes cambiar eso");
        }

        var (ok, hasta) = titulares.NoMolestar(salaId, rol, Context.ConnectionId, activo);
        if (!ok)
        {
            throw new HubException($"NoPermitido: este celular ya no es el {(rol == Rol.Staff ? "árbitro" : "presentador")}");
        }

        return new RespuestaDeNoMolestar(hasta is not null, hasta);
    }

    /// <summary>R-SAL-14: el dueño de la cuenta toma el árbitro o el presentador sin permiso del que lo tiene. El servidor vuelve a
    /// comprobar en cada llamada que la cuenta siga vigente y sea la anfitriona de esa sala (nada del cliente cuenta como prueba).
    /// <c>Tomado</c>: ya es el titular y debe llamar a <see cref="Unirse"/>. <c>NoEsDueno</c>: no puede (invitado con código, cuenta ajena…).</summary>
    public async Task<RespuestaDeTomarControl> TomarControl(Rol rol)
    {
        if (rol is not (Rol.Staff or Rol.Presentador) || Context.User?.IsInRole(rol.ToString()) != true || Context.User.SalaDeJuego() is not { } salaId)
        {
            throw new HubException("NoPermitido: no puedes tomar el control de ese rol");
        }

        if (!await PuedeTomarAsync(salaId))
        {
            return new RespuestaDeTomarControl("NoEsDueno");
        }

        conexionesDeSala.Registrar(Context, salaId, rol);
        if (!await titulares.TomarAsync(salaId, rol, Context.ConnectionId, Instancia(), Sesion()))
        {
            throw new HubException("Limitado: demasiadas tomas de control seguidas, espera un minuto");
        }

        var cuentaId = Context.User.FindFirst(EndpointsDeCuentas.ClaimCuenta)?.Value ?? "";
        var instancia = Instancia();
        var rolTexto = rol.ToString();
        LogTomaDeControl(logger, salaId, rolTexto, cuentaId, instancia);
        return new RespuestaDeTomarControl("Tomado");
    }

    /// <summary>R-ADM-25: la administración mira una sala en línea sin ser parte de ella. Solo lectura: se une a los grupos de las tres vistas pero
    /// no cuenta como árbitro, presentador ni pantalla (no toca la pausa R-PAU-04 ni a los titulares) y no manda comandos. El rol se lee de la base
    /// de datos en cada llamada. Sin partida en curso devuelve <c>PartidaId = null</c>: el cliente vuelve a llamar cuando aparezca una.</summary>
    public async Task<RespuestaDeEspiar> Espiar(string salaId)
    {
        if (Leer(ClaveRol) is not null)
        {
            throw new HubException("NoPermitido: esta conexión ya es parte de la partida");
        }

        if (await AdminVigenteAsync() is null)
        {
            throw new HubException("NoPermitido: solo la administración puede mirar");
        }

        if (string.IsNullOrWhiteSpace(salaId) || await salas.AbiertaAsync(salaId, Context.ConnectionAborted) is not { } sala)
        {
            throw new HubException("NoEncontrada: esa sala no está abierta");
        }

        if (await ProteccionDelSuperadmin.ProtegidaAsync(cuentas, sala.AnfitrionId, Context.User?.FindFirst(EndpointsDeCuentas.ClaimCuenta)?.Value))
        {
            throw new HubException("NoPermitido: la sala del superadmin no se mira"); // R-ADM-27
        }

        await SalirDeEspectadorAsync();
        var yaMiraba = Leer(ClaveEspectador) is (string previa, _) && previa == salaId;
        conexionesDeSala.RegistrarEspectador(Context, salaId);
        if (!yaMiraba)
        {
            await auditoria.RegistrarAsync(Context.User, "espiar", salaId, null, Context.ConnectionAborted);
        }

        var activas = await log.PartidasActivasDeAsync(salaId, Context.ConnectionAborted);
        var partidaId = activas.Count > 0 ? activas[0] : null;
        if (partidaId is null || await servicio.EstadoAsync(partidaId, Context.ConnectionAborted) is not { } estado)
        {
            Context.Items[ClaveEspectador] = (salaId, (string?)null);
            return new RespuestaDeEspiar(salaId, null, null, null, null);
        }

        foreach (var r in new[] { Rol.Tablero, Rol.Staff, Rol.Presentador })
        {
            await Groups.AddToGroupAsync(Context.ConnectionId, PublicadorSignalR.Grupo(partidaId, r), Context.ConnectionAborted);
        }

        Context.Items[ClaveEspectador] = (salaId, (string?)partidaId);
        return new RespuestaDeEspiar(
            salaId,
            partidaId,
            publicador.VistaActual(partidaId, Rol.Tablero, estado),
            publicador.VistaActual(partidaId, Rol.Staff, estado),
            publicador.VistaActual(partidaId, Rol.Presentador, estado));
    }

    private async Task SalirDeEspectadorAsync()
    {
        if (Leer(ClaveEspectador) is (_, string partidaAnterior))
        {
            foreach (var r in new[] { Rol.Tablero, Rol.Staff, Rol.Presentador })
            {
                await Groups.RemoveFromGroupAsync(Context.ConnectionId, PublicadorSignalR.Grupo(partidaAnterior, r));
            }
        }
    }

    /// <summary>R-SAL-13: el celular que ya está contesta si deja entrar a quien lo pidió.</summary>
    public Task<bool> ResponderEntrada(bool permitir) => titulares.ResponderAsync(Context.ConnectionId, permitir);

    /// <summary>R-SAL-13: el que esperaba se arrepintió.</summary>
    public Task CancelarEntrada() => titulares.CancelarAsync(Context.ConnectionId);

    /// <summary>D-51: el tablero avisa si ya activó el sonido (el navegador exige un clic). Solo informa al staff: no es un comando ni toca la partida.</summary>
    public async Task InformarSonido(bool activo)
    {
        if (Leer(ClavePartida) is not string partidaId || Leer(ClaveRol) is not Rol rol)
        {
            throw new HubException("Primero llama a Unirse");
        }

        if (rol != Rol.Tablero)
        {
            throw new HubException("NoPermitido: solo el tablero informa su sonido");
        }

        if (publicador.SonidoDelTablero(Context.ConnectionId, activo) is not null)
        {
            await PublicarAlStaffAsync(partidaId, await servicio.EstadoAsync(partidaId, Context.ConnectionAborted));
        }
    }

    public async Task<ResultadoComando> Enviar(SobreComando sobre)
    {
        ArgumentNullException.ThrowIfNull(sobre);
        if (Leer(ClaveEspectador) is not null)
        {
            // R-ADM-25: el espectador es de solo lectura.
            var soloMira = ResultadoComando.No(new Rechazo(CodigoRechazo.NoPermitido, "Estás mirando: no puedes mandar comandos"), 0);
            await Clients.Caller.SendAsync(PublicadorSignalR.EventoAviso, new Aviso("Rechazado", soloMira.Rechazo!.Mensaje));
            return soloMira;
        }

        if (Leer(ClavePartida) is not string partidaId || Leer(ClaveRol) is not Rol rol)
        {
            throw new HubException("Primero llama a Unirse");
        }

        if (rol is not Rol.Staff)
        {
            // A2: el tablero y el presentador no mandan comandos en Navidad. Se corta aquí, sin llegar al actor
            // ni al log (versión 0: este rechazo no consulta la partida).
            var sinPermiso = ResultadoComando.No(new Rechazo(CodigoRechazo.NoPermitido, "Esta pantalla no manda comandos"), 0);
            await Clients.Caller.SendAsync(PublicadorSignalR.EventoAviso, new Aviso("Rechazado", sinPermiso.Rechazo!.Mensaje));
            return sinPermiso;
        }

        // R-SAL-13: con sala, solo la conexión que hoy es la titular manda comandos. Una desplazada (que sigue abierta unos 300 ms)
        // se rechaza antes de tocar la partida. Con PIN (sin sala) no hay titular único.
        if (Context.User.SalaDeJuego() is { } salaDelComando && !titulares.EsTitular(salaDelComando, Rol.Staff, Context.ConnectionId))
        {
            var desplazado = ResultadoComando.No(new Rechazo(CodigoRechazo.NoPermitido, "Este celular ya no es el árbitro"), 0);
            await Clients.Caller.SendAsync(PublicadorSignalR.EventoAviso, new Aviso("Rechazado", desplazado.Rechazo!.Mensaje));
            return desplazado;
        }

        var comando = catalogo.Crear(sobre, rol, out var invalido);
        ResultadoComando resultado;
        if (comando is null)
        {
            var version = (await servicio.EstadoAsync(partidaId, Context.ConnectionAborted))?.Version ?? 0;
            resultado = ResultadoComando.No(invalido!, version);
        }
        else
        {
            try
            {
                resultado = await servicio.EnviarAsync(partidaId, comando, Context.ConnectionAborted);
            }
            catch (PartidaNoEncontradaException ex)
            {
                throw new HubException($"NoEncontrada: {ex.Message}");
            }
            catch (Exception ex) when (ex is not (OperationCanceledException or HubException))
            {
                LogFallaAlGuardar(logger, ex, sobre.Tipo, partidaId);
                throw new HubException("No se pudo guardar. Intenta otra vez con el mismo commandId.");
            }
        }

        if (!resultado.Aceptado)
        {
            await Clients.Caller.SendAsync(PublicadorSignalR.EventoAviso, new Aviso("Rechazado", resultado.Rechazo!.Mensaje));
        }
        else if (comando is Deshacer)
        {
            await publicador.AvisarATodosAsync(partidaId, new Aviso("Deshacer", "Se deshizo la última acción"), Context.ConnectionAborted);
        }

        return resultado;
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        vigilante.ConexionCerrada(Context.ConnectionId);
        conexionesDeSala.Quitar(Context.ConnectionId);
        await titulares.ConexionCerradaAsync(Context.ConnectionId);
        await QuitarTableroAsync();
        await base.OnDisconnectedAsync(exception);
    }

    /// <summary>Si esta conexión era un tablero, lo saca de la cuenta y avisa al staff.</summary>
    private async Task QuitarTableroAsync()
    {
        if (publicador.TableroDesconectado(Context.ConnectionId) is string partidaId)
        {
            await PublicarAlStaffAsync(partidaId, await servicio.EstadoAsync(partidaId, CancellationToken.None));
        }
    }

    private async Task PublicarAlStaffAsync(string partidaId, EstadoPartida? estado)
    {
        if (estado is null || estado.Terminal)
        {
            return;
        }

        try
        {
            await publicador.PublicarAsync(partidaId, estado, CancellationToken.None);
        }
#pragma warning disable CA1031 // Es solo un indicador para el staff: si no sale, la siguiente vista lo trae.
        catch (Exception ex)
#pragma warning restore CA1031
        {
            LogFallaAlPublicarTablero(logger, ex, partidaId);
        }
    }

    private async Task SalirAsync()
    {
        vigilante.ConexionCerrada(Context.ConnectionId);
        await QuitarTableroAsync();
        if (Leer(ClavePartida) is string anterior && Leer(ClaveRol) is Rol rolAnterior)
        {
            await Groups.RemoveFromGroupAsync(Context.ConnectionId, PublicadorSignalR.Grupo(anterior, rolAnterior));
        }
    }

    /// <summary>La sesión (<c>ClaimSesion</c>) de la cookie de esta conexión; null si no la trae.</summary>
    private string? Sesion() => Context.User?.FindFirst(EndpointsDeSesion.ClaimSesion)?.Value;

    /// <summary>R-ADM-22: dueño de la sala, o una cuenta con rol de administración (leído de la base de datos ahora) y la sala abierta.</summary>
    private async Task<bool> PuedeTomarAsync(string salaId)
    {
        if (await EsDuenoDeLaSalaAsync(salaId))
        {
            return true;
        }

        // La sala del superadmin no la toma otro admin (R-ADM-27).
        return await AdminVigenteAsync() is { } admin
            && await salas.AbiertaAsync(salaId, Context.ConnectionAborted) is { } sala
            && !await ProteccionDelSuperadmin.ProtegidaAsync(cuentas, sala.AnfitrionId, admin);
    }

    /// <summary>El id de la cuenta si la cookie trae una cuenta vigente (no PIN ni código) con rol de administración en la base de datos; si no, null.</summary>
    private async Task<string?> AdminVigenteAsync()
    {
        var usuario = Context.User;
        if (usuario?.FindFirst(EndpointsDeSesion.ClaimDeCasa) is not null
            || usuario?.FindFirst(EndpointsDeCuentas.ClaimCuenta)?.Value is not { Length: > 0 } cuentaId
            || usuario.FindFirst(EndpointsDeCuentas.ClaimSello)?.Value is not { } sello
            || !await cuentas.VigenteAsync(cuentaId, sello))
        {
            return null;
        }

        return await cuentas.RolDeAsync(cuentaId) != RolDeCuenta.Ninguno ? cuentaId : null;
    }

    /// <summary>La cookie trae la cuenta, la cuenta sigue vigente (existe y no cambió su contraseña) y es quien organizó esa sala abierta.</summary>
    private async Task<bool> EsDuenoDeLaSalaAsync(string salaId)
    {
        var usuario = Context.User;
        if (usuario?.FindFirst(EndpointsDeSesion.ClaimDeCasa) is not null
            || usuario?.FindFirst(EndpointsDeCuentas.ClaimCuenta)?.Value is not { Length: > 0 } cuentaId
            || usuario.FindFirst(EndpointsDeCuentas.ClaimSello)?.Value is not { } sello)
        {
            return false;
        }

        return await cuentas.VigenteAsync(cuentaId, sello) && await salas.EsAnfitrionAsync(salaId, cuentaId, Context.ConnectionAborted);
    }

    /// <summary>Identifica este celular (un valor guardado en el navegador que viaja en la URL de conexión). Si no llega o no sirve,
    /// cada conexión cuenta como un celular distinto.</summary>
    private string Instancia()
    {
        var valor = Context.GetHttpContext()?.Request.Query["instancia"].ToString();
        return valor is { Length: >= 8 and <= 64 } && valor.All(c => char.IsAsciiLetterOrDigit(c) || c == '-')
            ? valor
            : "conexion:" + Context.ConnectionId;
    }

    private object? Leer(string clave) => Context.Items.TryGetValue(clave, out var valor) ? valor : null;

    private bool TieneSesion() =>
        Context.User?.IsInRole(nameof(Rol.Staff)) == true || Context.User?.IsInRole(nameof(Rol.Presentador)) == true
        || Context.User?.IsInRole(nameof(Rol.Tablero)) == true;

    /// <summary>La última partida creada o cualquiera que siga activa.</summary>
    private async Task<bool> EsPartidaActualAsync(string partidaId)
    {
        if (await log.UltimaPartidaAsync(Context.ConnectionAborted) == partidaId)
        {
            return true;
        }

        return (await log.PartidasActivasDeAsync(null, Context.ConnectionAborted)).Contains(partidaId);
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "El dueño tomó el control de {Rol} en la sala {SalaId} (cuenta {CuentaId}, celular {Instancia})")]
    private static partial void LogTomaDeControl(ILogger logger, string salaId, string rol, string cuentaId, string instancia);

    [LoggerMessage(Level = LogLevel.Warning, Message = "No se pudo avisar al staff el estado del tablero de la partida {PartidaId}")]
    private static partial void LogFallaAlPublicarTablero(ILogger logger, Exception ex, string partidaId);

    [LoggerMessage(Level = LogLevel.Error, Message = "Falló el comando {Tipo} en la partida {PartidaId}")]
    private static partial void LogFallaAlGuardar(ILogger logger, Exception ex, string tipo, string partidaId);
}

/// <summary>Lo que contesta <c>PedirEntrada</c>: «Esperando» (con la hora en que vence), «Libre» (ya puede entrar), «Ocupado» (otro celular ya
/// está esperando), «Desalojado» (lo sacó el organizador) o «NoAtiende» (el titular activó «No molestar»; <c>Vence</c> es cuándo termina). <c>PuedeTomar</c>: quien pregunta es el dueño de la sala y puede tomar el control.</summary>
internal sealed record RespuestaDePedirEntrada(string Estado, DateTimeOffset? Vence, bool PuedeTomar = false);

/// <summary>Lo que contesta <c>NoMolestar</c>: si quedó activo y hasta cuándo.</summary>
internal sealed record RespuestaDeNoMolestar(bool Activo, DateTimeOffset? Hasta);

/// <summary>Lo que contesta <c>TomarControl</c>: «Tomado» o «NoEsDueno».</summary>
internal sealed record RespuestaDeTomarControl(string Estado);

/// <summary>Lo que contesta <c>Espiar</c> (R-ADM-25): la partida en curso de la sala y la última vista de cada pantalla. Sin partida, solo la sala.</summary>
internal sealed record RespuestaDeEspiar(string SalaId, string? PartidaId, SobreVista? Tablero, SobreVista? Staff, SobreVista? Presentador);
