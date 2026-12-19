using System.Security.Claims;
using CienChamacos.Api.Cuentas;
using CienChamacos.Api.Salas;
using CienChamacos.Domain;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.SignalR;

namespace CienChamacos.Api.Tests;

/// <summary>R-ADM-05: cada conexión del hub recuerda de qué cuenta es y desde cuándo, para listarlas por sala y cortar las de una cuenta.</summary>
public sealed class ConexionesPorCuentaTests
{
    private readonly RelojManual _reloj = new(new DateTimeOffset(2027, 1, 10, 12, 0, 0, TimeSpan.Zero));

    private ConexionesDeSala Crear() => new(_reloj);

    [Fact]
    public void Lista_las_conexiones_de_una_sala_con_su_cuenta_y_su_hora_de_la_mas_antigua_a_la_mas_nueva()
    {
        var c = Crear();
        c.Registrar(new ContextoFalso("a", "cuenta-ana"), "sala1", Rol.Staff);
        _reloj.Avanzar(TimeSpan.FromMinutes(3));
        c.Registrar(new ContextoFalso("b", null), "sala1", Rol.Presentador);
        c.Registrar(new ContextoFalso("z", "cuenta-beto"), "sala2", Rol.Staff);

        var lista = c.DeSala("sala1");

        Assert.Equal(["a", "b"], lista.Select(x => x.ConexionId));
        Assert.Equal(["cuenta-ana", null], lista.Select(x => x.CuentaId));
        Assert.Equal([Rol.Staff, Rol.Presentador], lista.Select(x => x.Rol));
        Assert.Equal(TimeSpan.FromMinutes(3), lista[1].Desde - lista[0].Desde);
        Assert.Empty(c.DeSala("no-existe"));
    }

    [Fact]
    public void Volver_a_registrar_la_misma_conexion_conserva_su_hora_de_inicio()
    {
        var c = Crear();
        var ctx = new ContextoFalso("a", "cuenta-ana");
        c.Registrar(ctx, "sala1", Rol.Staff);
        var inicio = c.DeSala("sala1").Single().Desde;
        _reloj.Avanzar(TimeSpan.FromMinutes(5));

        c.Registrar(ctx, "sala1", Rol.Staff);

        Assert.Equal(inicio, c.DeSala("sala1").Single().Desde);
    }

    [Fact]
    public void Cortar_espectadores_de_cuenta_deja_en_paz_su_propia_sala_y_a_los_demas()
    {
        var c = Crear();
        var propia = new ContextoFalso("a", "cuenta-ana");
        var mirando = new ContextoFalso("b", "cuenta-ana");
        var otro = new ContextoFalso("c", "cuenta-beto");
        c.Registrar(propia, "sala-ana", Rol.Staff);
        c.RegistrarEspectador(mirando, "sala-ajena");
        c.RegistrarEspectador(otro, "sala-ajena");

        Assert.Equal(1, c.CortarEspectadoresDeCuenta("cuenta-ana"));

        Assert.True(mirando.Abortada);
        Assert.False(propia.Abortada);
        Assert.False(otro.Abortada);
        Assert.Equal(1, c.EspectadoresDe("sala-ajena"));
    }

    [Fact]
    public void Cortar_de_cuenta_aborta_solo_las_conexiones_de_esa_cuenta_en_cualquier_sala()
    {
        var c = Crear();
        var ana1 = new ContextoFalso("a", "cuenta-ana");
        var ana2 = new ContextoFalso("b", "cuenta-ana");
        var beto = new ContextoFalso("c", "cuenta-beto");
        var invitado = new ContextoFalso("d", null);
        c.Registrar(ana1, "sala1", Rol.Staff);
        c.Registrar(ana2, "sala2", Rol.Staff);
        c.Registrar(beto, "sala1", Rol.Presentador);
        c.Registrar(invitado, "sala1", Rol.Staff);

        var cortadas = c.CortarDeCuenta("cuenta-ana");

        Assert.Equal(2, cortadas);
        Assert.True(ana1.Abortada);
        Assert.True(ana2.Abortada);
        Assert.False(beto.Abortada);
        Assert.False(invitado.Abortada);
        Assert.Equal(["c", "d"], c.DeSala("sala1").Select(x => x.ConexionId).Order());
        Assert.Equal(0, c.CortarDeCuenta("cuenta-ana"));
    }

    [Fact]
    public void Una_conexion_quitada_ya_no_sale_en_la_lista()
    {
        var c = Crear();
        c.Registrar(new ContextoFalso("a", "cuenta-ana"), "sala1", Rol.Staff);

        c.Quitar("a");

        Assert.Empty(c.DeSala("sala1"));
    }

    private sealed class RelojManual(DateTimeOffset inicio) : TimeProvider
    {
        private DateTimeOffset _ahora = inicio;

        public override DateTimeOffset GetUtcNow() => _ahora;

        public void Avanzar(TimeSpan t) => _ahora += t;
    }

    private sealed class ContextoFalso : HubCallerContext
    {
        private readonly ClaimsPrincipal _usuario;

        public ContextoFalso(string conexionId, string? cuentaId)
        {
            ConnectionId = conexionId;
            _usuario = new ClaimsPrincipal(new ClaimsIdentity(cuentaId is null ? [] : [new Claim(EndpointsDeCuentas.ClaimCuenta, cuentaId)], "prueba"));
        }

        public bool Abortada { get; private set; }

        public override string ConnectionId { get; }

        public override string? UserIdentifier => null;

        public override ClaimsPrincipal? User => _usuario;

        public override IDictionary<object, object?> Items { get; } = new Dictionary<object, object?>();

        public override IFeatureCollection Features { get; } = new FeatureCollection();

        public override CancellationToken ConnectionAborted => CancellationToken.None;

        public override void Abort() => Abortada = true;
    }
}
