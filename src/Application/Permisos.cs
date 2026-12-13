using CienChamacos.Domain;

namespace CienChamacos.Application;

/// <summary>
/// Qué rol puede mandar qué comando en la versión Navidad (docs/06-contratos.md, ADR 0010 paso 2).
/// Todos los manda el staff salvo <see cref="RelojVencido"/>, que es del sistema. El tablero y el presentador no mandan nada.
/// </summary>
public static class Permisos
{
    public static bool PuedeEnviar(Rol rol, Comando comando) => rol switch
    {
        Rol.Staff => comando is not RelojVencido,
        // Pausar del sistema = pausa automática cuando se cae el staff (R-PAU-04);
        // TerminarPartida del sistema = caducidad de una partida abandonada (R-FIN-04).
        Rol.Sistema => comando is RelojVencido or Pausar or TerminarPartida,
        _ => false,
    };
}
