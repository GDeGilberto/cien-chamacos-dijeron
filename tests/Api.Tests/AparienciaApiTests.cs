using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CienChamacos.Application;
using CienChamacos.Domain;
using Microsoft.Extensions.DependencyInjection;

namespace CienChamacos.Api.Tests;

/// <summary>D-48 de punta a punta: avatar y color de cada equipo en <c>POST /api/partidas</c> (validación, valores por defecto, log).</summary>
public sealed class AparienciaApiTests : IDisposable
{
    private readonly FabricaDeJuego _fabrica = new() { UsarMotorReal = true };

    private async Task<HttpResponseMessage> CrearAsync(object equipoA, object equipoB)
    {
        var cookie = await _fabrica.IniciarSesionAsync(Rol.Staff, FabricaDeJuego.PinStaff);
        using var cliente = _fabrica.ClienteSinCookies();
        using var solicitud = new HttpRequestMessage(HttpMethod.Post, "/api/partidas")
        {
            Content = JsonContent.Create(new { equipoA, equipoB }),
        };
        solicitud.Headers.Add("Cookie", cookie);
        return await cliente.SendAsync(solicitud);
    }

    private async Task<ConfigPartida> ConfigGuardadaAsync(HttpResponseMessage respuesta)
    {
        respuesta.EnsureSuccessStatusCode();
        var id = (await respuesta.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("partidaId").GetString()!;
        return (await _fabrica.Services.GetRequiredService<ILogDeEventos>().LeerAsync(id, default))!.Config;
    }

    [Fact]
    public async Task D48_lo_elegido_se_guarda_en_la_configuracion_de_la_partida()
    {
        var config = await ConfigGuardadaAsync(await CrearAsync(
            new { nombre = "A", avatar = "estrella", color = "coral" },
            new { nombre = "B", avatar = "arbolito", color = "menta" }));

        Assert.Equal(("estrella", "coral"), (config.AvatarDe(Equipo.A), config.ColorDe(Equipo.A)));
        Assert.Equal(("arbolito", "menta"), (config.AvatarDe(Equipo.B), config.ColorDe(Equipo.B)));
    }

    [Fact]
    public async Task D48_sin_elegir_cada_equipo_recibe_los_suyos_por_defecto_y_distintos()
    {
        var config = await ConfigGuardadaAsync(await CrearAsync(new { nombre = "A" }, new { nombre = "B" }));

        Assert.Equal(("chamaco", "oro"), (config.AvatarDe(Equipo.A), config.ColorDe(Equipo.A)));
        Assert.Equal(("bolita", "naranja"), (config.AvatarDe(Equipo.B), config.ColorDe(Equipo.B)));
    }

    [Fact]
    public async Task D48_si_el_rival_ya_tomo_el_de_por_defecto_se_completa_con_el_primero_libre()
    {
        // B elige justo lo que A tendría por defecto: A no debe repetirlo.
        var config = await ConfigGuardadaAsync(await CrearAsync(
            new { nombre = "A" },
            new { nombre = "B", avatar = "chamaco", color = "oro" }));

        Assert.NotEqual(config.AvatarDe(Equipo.A), config.AvatarDe(Equipo.B));
        Assert.NotEqual(config.ColorDe(Equipo.A), config.ColorDe(Equipo.B));
        Assert.Equal(("chamaco", "oro"), (config.AvatarDe(Equipo.B), config.ColorDe(Equipo.B)));
    }

    [Fact]
    public async Task D48_los_equipos_no_pueden_repetir_avatar_ni_color()
    {
        using var respuesta = await CrearAsync(
            new { nombre = "A", avatar = "nube", color = "azul" },
            new { nombre = "B", avatar = "nube", color = "azul" });

        Assert.Equal(HttpStatusCode.BadRequest, respuesta.StatusCode);
        var errores = (await respuesta.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errors");
        Assert.True(errores.TryGetProperty("equipoB.avatar", out _));
        Assert.True(errores.TryGetProperty("equipoB.color", out _));
    }

    [Fact]
    public async Task D48_un_avatar_o_color_desconocido_se_rechaza()
    {
        using var respuesta = await CrearAsync(
            new { nombre = "A", avatar = "dragon", color = "azul" },
            new { nombre = "B", color = "verdoso" });

        Assert.Equal(HttpStatusCode.BadRequest, respuesta.StatusCode);
        var errores = (await respuesta.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errors");
        Assert.True(errores.TryGetProperty("equipoA.avatar", out _));
        Assert.True(errores.TryGetProperty("equipoB.color", out _));
    }

    public void Dispose() => _fabrica.Dispose();
}
