using CienChamacos.Api.Salas;
using CienChamacos.Api.Sesion;
using CienChamacos.Application;
using CienChamacos.Domain;
using CienChamacos.Infrastructure;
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
    ILogger<HubDeJuego> logger) : Hub
{
    public const string Ruta = "/hub/juego";

    private const string ClavePartida = "partida";
    private const string ClaveRol = "rol";

    public async Task<SobreVista> Unirse(string partidaId, Rol rol)
    {
        if (rol is not (Rol.Tablero or Rol.Staff or Rol.Presentador))
        {
            throw new HubException("NoPermitido: rol desconocido");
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
            var (entra, anterior) = titulares.Intentar(salaId, rol, Context.ConnectionId, Instancia());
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
        if (Context.User.SalaId() is { } deSala && Context.User?.FindFirst(System.Security.Claims.ClaimTypes.Role)?.Value is { } rolDeSesion
            && Enum.TryParse<Rol>(rolDeSesion, out var rolCookie))
        {
            // La pantalla vinculada vale lo que valga el árbitro: se corta junto con él.
            conexionesDeSala.Registrar(Context, deSala, rolCookie == Rol.Tablero ? Rol.Staff : rolCookie);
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
        var (estado, vence) = await titulares.PedirAsync(salaId, rol, Context.ConnectionId, Instancia());
        return new RespuestaDePedirEntrada(estado, vence);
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

    [LoggerMessage(Level = LogLevel.Warning, Message = "No se pudo avisar al staff el estado del tablero de la partida {PartidaId}")]
    private static partial void LogFallaAlPublicarTablero(ILogger logger, Exception ex, string partidaId);

    [LoggerMessage(Level = LogLevel.Error, Message = "Falló el comando {Tipo} en la partida {PartidaId}")]
    private static partial void LogFallaAlGuardar(ILogger logger, Exception ex, string tipo, string partidaId);
}

/// <summary>Lo que contesta <c>PedirEntrada</c>: «Esperando» (con la hora en que vence), «Libre» (ya puede entrar) u «Ocupado» (otro celular ya está esperando).</summary>
internal sealed record RespuestaDePedirEntrada(string Estado, DateTimeOffset? Vence);
