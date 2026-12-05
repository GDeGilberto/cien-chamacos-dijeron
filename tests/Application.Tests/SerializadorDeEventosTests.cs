using CienChamacos.Domain;
using CienChamacos.Infrastructure.Persistencia;
using CienChamacos.Pruebas.Falsos;

namespace CienChamacos.Application.Tests;

public class SerializadorDeEventosTests
{
    private readonly SerializadorDeEventos _serializador = new([typeof(MotorFalso).Assembly]);

    [Fact]
    public void Descubre_los_eventos_concretos_por_reflexion()
    {
        Assert.Contains(nameof(XMarcadaFalsa), _serializador.Tipos);
        Assert.Contains(nameof(RelojIniciadoFalso), _serializador.Tipos);
    }

    [Fact]
    public void Ida_y_vuelta_conserva_el_evento_con_su_tipo()
    {
        var en = new DateTimeOffset(2026, 12, 24, 20, 0, 0, TimeSpan.Zero);
        var evento = new RelojIniciadoFalso("turno", 3, en.AddSeconds(5)) { En = en, CommandId = Guid.NewGuid() };

        var (tipo, json) = _serializador.Serializar(evento);
        var leido = _serializador.Deserializar(tipo, json);

        Assert.Equal(nameof(RelojIniciadoFalso), tipo);
        Assert.Equal(evento, leido);
        Assert.Contains("\"timerId\":\"turno\"", json, StringComparison.Ordinal);
    }

    [Fact]
    public void Los_enums_se_guardan_como_texto()
    {
        var (_, json) = _serializador.Serializar(new PausadaFalsa(TipoPausa.Recuperada) { En = DateTimeOffset.UnixEpoch });

        Assert.Contains("\"Recuperada\"", json, StringComparison.Ordinal);
    }

    [Fact]
    public void Un_tipo_desconocido_falla_con_mensaje_claro()
    {
        var ex = Assert.Throws<InvalidOperationException>(() => _serializador.Deserializar("EventoQueNoExiste", "{}"));
        Assert.Contains("EventoQueNoExiste", ex.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void El_serializador_del_dominio_se_puede_crear_aunque_aun_no_haya_eventos()
    {
        Assert.NotNull(SerializadorDeEventos.DelDominio());
    }
}
