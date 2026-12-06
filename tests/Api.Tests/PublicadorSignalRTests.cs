using CienChamacos.Api.TiempoReal;
using CienChamacos.Domain;
using CienChamacos.Pruebas.Falsos;
using Microsoft.AspNetCore.SignalR;

namespace CienChamacos.Api.Tests;

public sealed class PublicadorSignalRTests
{
    private static EstadoPartida Estado(long version, int banco) => new()
    {
        PartidaId = "p1",
        Config = Datos.Config,
        Preguntas = [.. Datos.Preguntas],
        Version = version,
        Banco = banco,
    };

    private static PublicadorSignalR Crear() => new(new HubFalso(), new ProyectorFalso(), TimeProvider.System);

    [Fact]
    public void M7_un_estado_viejo_no_reemplaza_la_vista_ya_publicada()
    {
        var publicador = Crear();
        var nueva = publicador.Actualizar("p1", Rol.Staff, Estado(version: 2, banco: 10));
        Assert.NotNull(nueva);

        // Un Unirse que leyó el estado antes de la publicación llega tarde con la versión anterior.
        var vieja = publicador.Actualizar("p1", Rol.Staff, Estado(version: 1, banco: 0));

        Assert.Null(vieja);
        var vigente = publicador.VistaActual("p1", Rol.Staff, Estado(version: 1, banco: 0));
        Assert.Equal(nueva.Seq, vigente.Seq);
        Assert.Equal(10, vigente.Payload.GetProperty("comun").GetProperty("banco").GetInt32());
    }

    [Fact]
    public void M7_un_estado_mas_nuevo_si_avanza_el_seq()
    {
        var publicador = Crear();
        var primera = publicador.Actualizar("p1", Rol.Staff, Estado(version: 1, banco: 0));
        var segunda = publicador.Actualizar("p1", Rol.Staff, Estado(version: 2, banco: 10));

        Assert.Equal(primera!.Seq + 1, segunda!.Seq);
    }

    [Fact]
    public void M7_la_version_mas_nueva_sin_cambio_de_vista_tambien_descarta_las_viejas()
    {
        var publicador = Crear();
        publicador.Actualizar("p1", Rol.Staff, Estado(version: 1, banco: 0));
        Assert.Null(publicador.Actualizar("p1", Rol.Staff, Estado(version: 2, banco: 0)));

        // Una vista distinta con versión 1 es anterior a la 2 ya vista: se descarta.
        Assert.Null(publicador.Actualizar("p1", Rol.Staff, Estado(version: 1, banco: 99)));
    }

    private sealed class HubFalso : IHubContext<HubDeJuego>
    {
        public IHubClients Clients => throw new NotSupportedException();

        public IGroupManager Groups => throw new NotSupportedException();
    }
}
