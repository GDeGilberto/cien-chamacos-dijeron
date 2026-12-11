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

    [Fact]
    public void D_51_el_staff_ve_si_hay_tablero_y_si_activo_el_sonido()
    {
        var publicador = Crear();
        Assert.Equal(new TableroVista(false, false), Tablero(publicador));

        Assert.True(publicador.TableroConectado("p1", "c1"));
        Assert.Equal(new TableroVista(true, false), Tablero(publicador));

        Assert.Equal("p1", publicador.SonidoDelTablero("c1", true));
        Assert.Equal(new TableroVista(true, true), Tablero(publicador));
        Assert.Null(publicador.SonidoDelTablero("c1", true)); // sin cambio, no se republica

        Assert.Equal("p1", publicador.TableroDesconectado("c1"));
        Assert.Equal(new TableroVista(false, false), Tablero(publicador));
        Assert.Null(publicador.TableroDesconectado("c1"));
    }

    [Fact]
    public void D_51_con_dos_tableros_el_sonido_activo_es_el_de_cualquiera_y_se_conecta_hasta_que_se_van_los_dos()
    {
        var publicador = Crear();
        publicador.TableroConectado("p1", "c1");
        Assert.False(publicador.TableroConectado("p1", "c2")); // ya había uno: el staff no ve cambio
        publicador.SonidoDelTablero("c2", true);
        Assert.Equal(new TableroVista(true, true), Tablero(publicador));

        publicador.TableroDesconectado("c2");
        Assert.Equal(new TableroVista(true, false), Tablero(publicador));
        publicador.TableroDesconectado("c1");
        Assert.Equal(new TableroVista(false, false), Tablero(publicador));
    }

    [Fact]
    public void D_51_el_audio_inicial_del_staff_trae_la_musica_a_100_y_sin_el_indicador_el_tablero_no_lo_ve()
    {
        var publicador = Crear();
        publicador.TableroConectado("p1", "c1");
        var staff = publicador.VistaActual("p1", Rol.Staff, Estado(1, 0)).Payload;
        Assert.Equal(100, staff.GetProperty("audio").GetProperty("volumenMusica").GetInt32());
        var tablero = publicador.VistaActual("p1", Rol.Tablero, Estado(1, 0)).Payload;
        Assert.False(tablero.TryGetProperty("tablero", out _));
    }

    private static TableroVista Tablero(PublicadorSignalR publicador)
    {
        var json = publicador.Actualizar("p1", Rol.Staff, Estado(version: 1, banco: 0))?.Payload
            ?? publicador.VistaActual("p1", Rol.Staff, Estado(version: 1, banco: 0)).Payload;
        var t = json.GetProperty("tablero");
        return new TableroVista(t.GetProperty("conectado").GetBoolean(), t.GetProperty("sonidoActivo").GetBoolean());
    }

    private sealed class HubFalso : IHubContext<HubDeJuego>
    {
        public IHubClients Clients => throw new NotSupportedException();

        public IGroupManager Groups => throw new NotSupportedException();
    }
}
