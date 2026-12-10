namespace CienChamacos.Domain;

/// <summary>Avatar y color que cada equipo elige al crear la partida (D-48). Son identificadores estables en minúsculas: el
/// dibujo y el tono de cada color viven en el cliente (web/src/app/core/apariencia.ts). Mismos ids que en Figma, hoja «Avatares».</summary>
public static class Apariencia
{
    public static IReadOnlyList<string> Avatares { get; } =
        ["chamaco", "bolita", "nube", "estrella", "gota", "panal", "pastilla", "arbolito"];

    public static IReadOnlyList<string> Colores { get; } =
        ["oro", "naranja", "coral", "rojo", "rosa", "violeta", "azul", "celeste", "cian", "menta", "lima", "crema"];

    /// <summary>Lo que usa el equipo cuando no se eligió nada (partidas guardadas antes de D-48 y solicitudes sin el campo).</summary>
    public static string AvatarPorDefecto(Equipo equipo) => equipo == Equipo.A ? "chamaco" : "bolita";

    public static string ColorPorDefecto(Equipo equipo) => equipo == Equipo.A ? "oro" : "naranja";

    /// <summary>D-49: id de la canción que suena en el tablero cuando no se eligió otra (partidas guardadas antes y solicitudes sin el
    /// campo). Es la única pista que viaja dentro del repo (<c>web/public/musica/deck-the-halls.opus</c>); el resto del catálogo se
    /// descarga a pedido. El Domain solo guarda el id: no toca disco ni conoce el catálogo.</summary>
    public const string MusicaPorDefecto = "deck-the-halls-dizzy-crow";
}
