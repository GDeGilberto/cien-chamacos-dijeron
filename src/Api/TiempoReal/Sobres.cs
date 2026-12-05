using System.Text.Json;

namespace CienChamacos.Api.TiempoReal;

/// <summary>Comando que manda una pantalla (docs/06-contratos.md). <see cref="Tipo"/> es el nombre del record C#.</summary>
internal sealed record SobreComando(string Tipo, Guid CommandId, long? TurnoId, JsonElement? Payload);

/// <summary>Vista de un rol. <see cref="Seq"/> es propio del rol y crece de uno en uno (ADR 0009) dentro de una
/// <see cref="Epoca"/> (un arranque del servidor). Si la época cambia, la pantalla reinicia su contador.</summary>
internal sealed record SobreVista(string Tipo, Guid Epoca, long Seq, JsonElement Payload);

/// <summary>Aviso de 3 s en pantalla: <c>Deshacer</c> o <c>Rechazado</c> (R-DSH-04).</summary>
internal sealed record Aviso(string Tipo, string Texto);
