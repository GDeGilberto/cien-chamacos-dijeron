namespace CienChamacos.Application;

/// <summary>Envío de correos detrás de una interfaz (ADR 0018). Sin proveedor configurado <see cref="Disponible"/> es false
/// y no se ofrecen las cuentas con correo.</summary>
public interface ICorreo
{
    bool Disponible { get; }

    Task EnviarAsync(string para, string asunto, string texto, CancellationToken ct);
}
