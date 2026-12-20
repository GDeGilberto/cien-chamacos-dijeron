namespace CienChamacos.Application;

/// <summary>Envío de correos detrás de una interfaz (ADR 0018). Sin proveedor configurado <see cref="Disponible"/> es false
/// y no se ofrecen las cuentas con correo.</summary>
public interface ICorreo
{
    bool Disponible { get; }

    Task EnviarAsync(string para, string asunto, string texto, CancellationToken ct);

    /// <summary>Envía el correo con versión HTML además del texto plano. Quien no sepa de HTML manda solo el texto.</summary>
    Task EnviarAsync(string para, string asunto, string texto, string html, CancellationToken ct) =>
        EnviarAsync(para, asunto, texto, ct);
}
