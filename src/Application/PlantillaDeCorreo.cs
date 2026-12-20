using System.Globalization;
using System.Text;

namespace CienChamacos.Application;

/// <summary>Versión HTML de los correos del juego: una tarjeta sencilla con estilos en línea (los clientes de correo
/// ignoran las hojas de estilo). El texto plano sigue yendo siempre como respaldo.</summary>
public static class PlantillaDeCorreo
{
    private const string Fondo = "#0b1230";
    private const string Dorado = "#f5c542";

    /// <param name="titulo">Encabezado de la tarjeta.</param>
    /// <param name="parrafos">Texto en párrafos; se escapa, nunca se interpreta como HTML.</param>
    /// <param name="destacado">Código o contraseña que debe poder leerse y copiarse sin error; null si no hay.</param>
    public static string Armar(string titulo, IReadOnlyList<string> parrafos, string? destacado = null)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(titulo);
        ArgumentNullException.ThrowIfNull(parrafos);

        var h = new StringBuilder();
        h.Append("<!DOCTYPE html><html lang=\"es\"><body style=\"margin:0;padding:24px;background:#eef0f6;font-family:Arial,Helvetica,sans-serif;color:#1c2240\">");
        h.Append("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\"><tr><td align=\"center\">");
        h.Append("<table role=\"presentation\" width=\"520\" cellpadding=\"0\" cellspacing=\"0\" style=\"max-width:520px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden\">");
        h.Append(CultureInfo.InvariantCulture, $"<tr><td style=\"background:{Fondo};padding:20px 28px;color:{Dorado};font-size:20px;font-weight:bold;letter-spacing:1px\">CIEN CHAMACOS DIJERON</td></tr>");
        h.Append("<tr><td style=\"padding:28px\">");
        h.Append(CultureInfo.InvariantCulture, $"<h1 style=\"margin:0 0 16px;font-size:20px;color:{Fondo}\">{Texto(titulo)}</h1>");
        if (destacado is not null)
        {
            h.Append(CultureInfo.InvariantCulture, $"<p style=\"margin:0 0 20px;padding:16px;text-align:center;background:#f4f6fb;border:2px dashed {Dorado};border-radius:8px;font-family:Consolas,'Courier New',monospace;font-size:28px;font-weight:bold;letter-spacing:4px;color:{Fondo}\">{Texto(destacado)}</p>");
        }

        foreach (var p in parrafos)
        {
            h.Append(CultureInfo.InvariantCulture, $"<p style=\"margin:0 0 12px;font-size:15px;line-height:1.5\">{Texto(p)}</p>");
        }

        h.Append("</td></tr></table></td></tr></table></body></html>");
        return h.ToString();
    }

    private static string Texto(string valor) => valor
        .Replace("&", "&amp;", StringComparison.Ordinal)
        .Replace("<", "&lt;", StringComparison.Ordinal)
        .Replace(">", "&gt;", StringComparison.Ordinal)
        .Replace("\"", "&quot;", StringComparison.Ordinal)
        .Replace("'", "&#39;", StringComparison.Ordinal);
}
