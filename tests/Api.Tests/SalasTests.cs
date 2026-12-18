using CienChamacos.Application;
using CienChamacos.Domain;
using CienChamacos.Infrastructure.Persistencia;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace CienChamacos.Api.Tests;

public sealed class SalasTests : IAsyncLifetime, IDisposable
{
    private readonly FabricaDeJuego _fabrica = new();

    private ServicioDeSalas Salas => _fabrica.Services.GetRequiredService<ServicioDeSalas>();

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync() => await _fabrica.DisposeAsync();

    public void Dispose()
    {
        _fabrica.Dispose();
        _fabrica.BorrarCarpeta();
    }

    [Fact]
    public async Task R_SAL_01_pedir_otra_sala_devuelve_la_que_ya_esta_abierta()
    {
        var salas = await Task.WhenAll(
            Salas.AbrirAsync("ana", "Posada", default),
            Salas.AbrirAsync("ana", "Otra", default),
            Salas.AbrirAsync("ana", "Otra más", default));

        Assert.Single(salas.Select(s => s.Id).Distinct());
        Assert.NotEqual(salas[0].Id, (await Salas.AbrirAsync("beto", "Posada", default)).Id);
    }

    [Fact]
    public async Task R_SAL_02_cada_rol_tiene_su_codigo_sin_letras_que_se_confunden()
    {
        var sala = await Salas.AbrirAsync("ana", "Posada", default);

        Assert.NotEqual(sala.CodigoArbitro, sala.CodigoPresentador);
        foreach (var codigo in new[] { sala.CodigoArbitro, sala.CodigoPresentador })
        {
            Assert.Equal(CodigoDeSala.Largo, codigo.Length);
            Assert.DoesNotContain(codigo, c => "0O1IL".Contains(c, StringComparison.Ordinal));
        }

        Assert.Equal(Rol.Staff, (await Salas.CanjearAsync(sala.CodigoArbitro, default))!.Rol);
        Assert.Equal(Rol.Presentador, (await Salas.CanjearAsync(sala.CodigoPresentador, default))!.Rol);
    }

    [Fact]
    public async Task R_SAL_03_generar_otro_codigo_anula_el_anterior_y_su_sesion()
    {
        var sala = await Salas.AbrirAsync("ana", "Posada", default);
        var arbitro = (await Salas.CanjearAsync(sala.CodigoArbitro, default))!;
        var presentador = (await Salas.CanjearAsync(sala.CodigoPresentador, default))!;

        var nueva = (await Salas.RotarAsync(sala.Id, Rol.Staff, default))!;

        Assert.Null(await Salas.CanjearAsync(sala.CodigoArbitro, default));
        Assert.False(await Salas.VigenteAsync(arbitro, default));
        Assert.True(await Salas.VigenteAsync(presentador, default));
        Assert.NotNull(await Salas.CanjearAsync(nueva.CodigoArbitro, default));
    }

    [Fact]
    public async Task R_SAL_03_al_cerrar_la_sala_sus_codigos_dejan_de_servir_y_se_puede_abrir_otra()
    {
        var sala = await Salas.AbrirAsync("ana", "Posada", default);
        var acceso = (await Salas.CanjearAsync(sala.CodigoPresentador, default))!;

        await Salas.CerrarAsync(sala.Id, default);

        Assert.Null(await Salas.CanjearAsync(sala.CodigoPresentador, default));
        Assert.False(await Salas.VigenteAsync(acceso, default));
        Assert.Null(await Salas.RotarAsync(sala.Id, Rol.Staff, default));
        Assert.NotEqual(sala.Id, (await Salas.AbrirAsync("ana", "Posada", default)).Id);
    }

    [Fact]
    public async Task R_SAL_04_el_codigo_vale_en_minusculas_y_con_espacios()
    {
        var sala = await Salas.AbrirAsync("ana", "Posada", default);
        var escrito = $" {sala.CodigoArbitro[..3]} {sala.CodigoArbitro[3..]} ".ToLowerInvariant();

        Assert.Equal(sala.Id, (await Salas.CanjearAsync(escrito, default))!.SalaId);
        Assert.Null(await Salas.CanjearAsync("123", default));
        Assert.Null(await Salas.CanjearAsync(null, default));
    }

    [Fact]
    public async Task Los_codigos_no_se_guardan_en_claro_y_siguen_sirviendo_tras_reiniciar()
    {
        var sala = await Salas.AbrirAsync("ana", "Posada", default);
        await using (var db = await _fabrica.Services.GetRequiredService<IDbContextFactory<JuegoDbContext>>().CreateDbContextAsync())
        {
            var fila = await db.Salas.SingleAsync();
            Assert.DoesNotContain(sala.CodigoArbitro, fila.ArbitroHuella + fila.ArbitroCifrado, StringComparison.Ordinal);
        }

        await using var otra = new FabricaDeJuego(_fabrica.Carpeta);
        var salas = otra.Services.GetRequiredService<ServicioDeSalas>();

        Assert.Equal(sala.Id, (await salas.CanjearAsync(sala.CodigoArbitro, default))!.SalaId);
        Assert.Equal(sala, await salas.AbrirAsync("ana", "Posada", default));
    }
}
