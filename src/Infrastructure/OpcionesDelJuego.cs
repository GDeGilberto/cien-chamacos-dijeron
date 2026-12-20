namespace CienChamacos.Infrastructure;

/// <summary>Sección <c>Juego</c> de la configuración (appsettings, variables <c>Juego__*</c> o el <c>.env</c>).</summary>
public sealed class OpcionesDelJuego
{
    public const string Seccion = "Juego";

    /// <summary>PIN del staff (<c>PIN_STAFF</c> en el <c>.env</c>). Vacío = nadie entra como staff.</summary>
    public string PinStaff { get; set; } = "";

    /// <summary>PIN del presentador (<c>PIN_PRESENTADOR</c>).</summary>
    public string PinPresentador { get; set; } = "";

    /// <summary>Clave del header <c>X-Ops-Clave</c> para <c>/ops/*</c> (<c>OPS_CLAVE</c>). Vacía = <c>/ops/*</c> cerrado.</summary>
    public string OpsClave { get; set; } = "";

    public string PreguntasCsv { get; set; } = "/data/preguntas.csv";

    /// <summary>Carpeta de las canciones descargadas a pedido del staff (D-49). En Docker vive en el volumen <c>/data</c>.</summary>
    public string CarpetaMusica { get; set; } = "/data/musica";

    public string CarpetaRespaldos { get; set; } = "/data/respaldos";

    /// <summary>Respaldos <c>VACUUM INTO</c> que se conservan (docs/06-contratos.md).</summary>
    public int RespaldosAConservar { get; set; } = 10;

    /// <summary>Cada cuántas horas el servidor respalda la base por su cuenta. 0 = solo a pedido.</summary>
    public int RespaldoCadaHoras { get; set; } = 24;

    /// <summary>Copias de <c>preguntas.csv</c> que se conservan en <see cref="CarpetaRespaldos"/> antes de cada edición (D-40).</summary>
    public int RespaldosDePreguntasAConservar { get; set; } = 20;

    /// <summary>Carpeta de las llaves de Data Protection (firman la cookie). Null = la de ASP.NET por defecto.
    /// En Docker va en el volumen para que la sesión del staff sobreviva a un reinicio.</summary>
    public string? CarpetaLlaves { get; set; }

    /// <summary>Solo desarrollo y pruebas. En producción migra el servicio <c>migrate</c> (ADR 0006).</summary>
    public bool MigrarAlArrancar { get; set; }

    /// <summary>Orígenes permitidos para el hub y los POST (A5). Vacío = solo el mismo host.</summary>
    public IList<string> OrigenesPermitidos { get; } = [];

    /// <summary>IPs de proxies (Caddy) de los que se acepta <c>X-Forwarded-For</c> (A6).</summary>
    public IList<string> ProxiesConocidos { get; } = [];

    public const string RedesDeDocker = "172.16.0.0/12";

    /// <summary>Subredes (CIDR, separadas por coma) de las que también se acepta <c>X-Forwarded-For</c>.
    /// Por defecto, la red privada que usa Docker para sus redes puente (172.16.0.0/12), donde vive Caddy
    /// si corre en otro contenedor. Vacío = solo <see cref="ProxiesConocidos"/>.</summary>
    public string RedesDeProxy { get; set; } = RedesDeDocker;

    /// <summary>Llave de la API de Brevo (<c>Juego__BrevoApiKey</c>) y remitente verificado. Sin ellas no hay cuentas con correo.</summary>
    public string BrevoApiKey { get; set; } = "";

    /// <summary>Dirección del envío de Brevo (<c>Juego__BrevoUrl</c>). Solo se cambia en las pruebas E2E, que apuntan a un Brevo falso.</summary>
    public string BrevoUrl { get; set; } = "https://api.brevo.com/v3/smtp/email";

    public string CorreoRemitente { get; set; } = "";

    /// <summary>Correo de quien administra todo (<c>Juego__CorreoSuperadmin</c>). Al arrancar, si todavía no hay superadmin, se crea esa
    /// cuenta con una contraseña temporal que se manda por correo (R-ADM-02). Vacío: no se crea nada.</summary>
    public string CorreoSuperadmin { get; set; } = "";

    public string CorreoRemitenteNombre { get; set; } = "Cien Chamacos Dijeron";

    /// <summary>Si /tablero puede abrirse sin vincular y mostrar el juego de la casa (la posada). En false, cada pantalla
    /// se vincula con un árbitro (R-SAL-10): desarrollo y público.</summary>
    public bool TableroSinVinculo { get; set; } = true;

    /// <summary>Segundos que tiene el celular que ya ocupa el rol (árbitro o presentador) para dejar entrar a otro antes de que
    /// entre solo (R-SAL-13). Configurable para las pruebas.</summary>
    public int PlazoDeEntradaSegundos { get; set; } = 15;

    /// <summary>R-SAL-13: tras caerse el árbitro o el presentador, su lugar queda guardado para su celular este tiempo; otro celular espera a que acabe.</summary>
    public int GraciaDeTitularSegundos { get; set; } = 30;

    /// <summary>R-SAL-16: cuánto dura el «No molestar» del árbitro o presentador (por defecto 10 min). Configurable para las pruebas.</summary>
    public int NoMolestarSegundos { get; set; } = 600;

    /// <summary>R-DAT-01: las partidas de una sala ya terminadas se borran (con todo su log) cuando pasan estos días sin actividad. 0 apaga el borrado.</summary>
    public int RetencionPartidasDias { get; set; } = 30;

    /// <summary>R-DAT-02: una cuenta sin rol que no entra en estos días se borra (después de avisarle). 0 apaga el borrado.</summary>
    public int RetencionCuentasDias { get; set; } = 365;

    /// <summary>R-DAT-02: con cuántos días de anticipación se le avisa por correo a quien está por perder su cuenta.</summary>
    public int AvisoDeBorradoCuentasDias { get; set; } = 30;

    /// <summary>Una cuenta que nunca confirmó su correo se borra a las tantas horas (así un registro falso no se queda para siempre). 0 apaga el borrado.</summary>
    public int RetencionSinConfirmarHoras { get; set; } = 48;

    /// <summary>Tope de correos de cuenta (registro, reenvío y «olvidé mi contraseña») por hora entre todos los visitantes: protege la cuota del proveedor de correo
    /// (Brevo gratis: unos 300 al día) de quien registre direcciones distintas sin parar. 0 lo apaga.</summary>
    public int CorreosMaxPorHora { get; set; } = 100;

    /// <summary>Gracia antes de la pausa automática si se cae el staff (R-PAU-04, D-12).</summary>
    public int GraciaStaffSegundos { get; set; } = 10;

    /// <summary>Partidas sin terminar que se aceptan a la vez; con ese número, crear otra responde 429. 0 = sin tope.</summary>
    public int MaxPartidasActivas { get; set; } = 20;

    /// <summary>Horas sin ningún comando tras las que una partida queda Abandonada (R-FIN-04). 0 = no caducan.</summary>
    public int CaducidadPartidaHoras { get; set; } = 12;

    /// <summary>Conexiones al hub a la vez, en total y desde una misma IP. 0 = sin tope.</summary>
    public int MaxConexiones { get; set; } = 500;

    public int MaxConexionesPorIp { get; set; } = 40;

    /// <summary>Llamadas al hub que una conexión puede hacer cada 10 segundos. 0 = sin límite.</summary>
    public int LlamadasPorConexion { get; set; } = 60;

    /// <summary>Bytes del mensaje más grande que el hub acepta de un cliente. Los comandos pesan unos cientos.</summary>
    public int TamanoMaximoDeMensaje { get; set; } = 8 * 1024;

    /// <summary>Marca la cookie como <c>Secure</c>. Solo cuando haya HTTPS (08-seguridad.md).</summary>
    public bool CookieSegura { get; set; }
}
