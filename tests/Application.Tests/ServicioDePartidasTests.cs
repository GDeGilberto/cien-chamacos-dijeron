using CienChamacos.Domain;
using CienChamacos.Infrastructure.Relojes;
using CienChamacos.Pruebas.Falsos;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Time.Testing;

namespace CienChamacos.Application.Tests;

public sealed class ServicioDePartidasTests : IAsyncLifetime
{
    private readonly Bitacora _bitacora = new();
    private readonly LogEnMemoria _log;
    private readonly PublicadorEspia _publicador;
    private readonly FakeTimeProvider _tiempo = new(new DateTimeOffset(2026, 12, 24, 20, 0, 0, TimeSpan.Zero));
    private readonly List<IAsyncDisposable> _desechables = [];

    public ServicioDePartidasTests()
    {
        _log = new LogEnMemoria(_bitacora);
        _publicador = new PublicadorEspia(_bitacora);
    }

    [Fact]
    public async Task D_41_el_audio_del_staff_va_a_la_vista_sin_tocar_el_log_ni_la_version()
    {
        var servicio = Crear();
        var id = await servicio.CrearAsync(Datos.Config, false, default);
        await servicio.EnviarAsync(id, new EmpezarPartida { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default);
        var eventos = _log.Eventos(id).Count;
        var estado = (await servicio.EstadoAsync(id, default))!;

        var r = await servicio.EnviarAsync(id, new AjustarAudio(40, true, false, false, 35) { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default);

        Assert.True(r.Aceptado);
        Assert.Equal(eventos, _log.Eventos(id).Count);
        Assert.Equal(new AudioVista(40, true, false, false, 35), Assert.Single(_publicador.Audios));
        Assert.Equal(estado.Version, (await servicio.EstadoAsync(id, default))!.Version);
    }

    [Fact]
    public async Task D_41_el_audio_solo_lo_manda_el_staff_y_con_volumen_de_0_a_100()
    {
        var servicio = Crear();
        var id = await servicio.CrearAsync(Datos.Config, false, default);

        var tablero = await servicio.EnviarAsync(id, new AjustarAudio(50, false, true) { CommandId = Guid.NewGuid(), Rol = Rol.Tablero }, default);
        var presentador = await servicio.EnviarAsync(id, new AjustarAudio(50, false, true) { CommandId = Guid.NewGuid(), Rol = Rol.Presentador }, default);
        var fuera = await servicio.EnviarAsync(id, new AjustarAudio(101, false, true) { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default);

        Assert.Equal(CodigoRechazo.NoPermitido, tablero.Rechazo!.Codigo);
        Assert.Equal(CodigoRechazo.NoPermitido, presentador.Rechazo!.Codigo);
        Assert.Equal(CodigoRechazo.DatosInvalidos, fuera.Rechazo!.Codigo);
        Assert.Empty(_publicador.Audios);
    }

    [Fact]
    public async Task D_51_el_volumen_de_la_musica_va_de_0_a_100_y_por_defecto_es_100()
    {
        var servicio = Crear();
        var id = await servicio.CrearAsync(Datos.Config, false, default);

        var fuera = await servicio.EnviarAsync(id, new AjustarAudio(50, false, true, true, 101) { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default);
        var negativo = await servicio.EnviarAsync(id, new AjustarAudio(50, false, true, true, -1) { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default);
        Assert.Equal(CodigoRechazo.DatosInvalidos, fuera.Rechazo!.Codigo);
        Assert.Equal(CodigoRechazo.DatosInvalidos, negativo.Rechazo!.Codigo);
        Assert.Empty(_publicador.Audios);

        // Un comando viejo, sin volumenMusica, deja la música a su volumen base.
        await servicio.EnviarAsync(id, new AjustarAudio(50, false, true) { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default);
        Assert.Equal(100, Assert.Single(_publicador.Audios).VolumenMusica);
    }

    [Fact]
    public async Task D_41_el_mismo_commandId_del_audio_se_aplica_una_vez()
    {
        var servicio = Crear();
        var id = await servicio.CrearAsync(Datos.Config, false, default);
        var comando = new AjustarAudio(30, false, true) { CommandId = Guid.NewGuid(), Rol = Rol.Staff };

        await servicio.EnviarAsync(id, comando, default);
        await servicio.EnviarAsync(id, comando, default);

        Assert.Single(_publicador.Audios);
    }

    [Fact]
    public async Task ADR_0010_mismo_commandId_se_aplica_una_vez_y_devuelve_el_mismo_resultado()
    {
        var servicio = Crear();
        var id = await servicio.CrearAsync(Datos.Config, false, default);
        await servicio.EnviarAsync(id, new EmpezarPartida { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default);

        var x = new MarcarX { CommandId = Guid.NewGuid(), Rol = Rol.Staff };
        var primero = await servicio.EnviarAsync(id, x, default);
        var segundo = await servicio.EnviarAsync(id, x, default);

        Assert.True(primero.Aceptado);
        Assert.Equal(primero, segundo);
        Assert.Single(_log.Eventos(id).OfType<XMarcadaFalsa>());
        Assert.Equal(1, (await servicio.EstadoAsync(id, default))!.Xs);
    }

    [Fact]
    public async Task ADR_0010_commandId_ya_en_el_log_tras_reiniciar_no_se_aplica_otra_vez()
    {
        var primero = Crear();
        var id = await primero.CrearAsync(Datos.Config, false, default);
        await primero.EnviarAsync(id, new EmpezarPartida { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default);
        var x = new MarcarX { CommandId = Guid.NewGuid(), Rol = Rol.Staff };
        await primero.EnviarAsync(id, x, default);

        var segundo = Crear();
        var resultado = await segundo.EnviarAsync(id, x, default);

        Assert.True(resultado.Aceptado);
        Assert.Single(_log.Eventos(id).OfType<XMarcadaFalsa>());
    }

    [Fact]
    public async Task ADR_0003_guarda_luego_programa_relojes_y_al_final_publica()
    {
        var servicio = Crear();
        var id = await servicio.CrearAsync(Datos.Config, false, default);
        var antes = _bitacora.Pasos.Count;

        await servicio.EnviarAsync(id, new EmpezarPartida { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default);

        Assert.Equal(["guardar", "relojes", "publicar"], _bitacora.Pasos.Skip(antes));
    }

    [Fact]
    public async Task ADR_0003_si_guardar_falla_no_publica_ni_cambia_el_estado()
    {
        var servicio = Crear();
        var id = await servicio.CrearAsync(Datos.Config, false, default);
        var publicados = _publicador.Publicados.Count;
        var empezar = new EmpezarPartida { CommandId = Guid.NewGuid(), Rol = Rol.Staff };

        _log.FallarAlAgregar = true;
        await Assert.ThrowsAsync<IOException>(() => servicio.EnviarAsync(id, empezar, default));

        Assert.Equal(publicados, _publicador.Publicados.Count);
        var estado = await servicio.EstadoAsync(id, default);
        Assert.Equal(Fase.Preparando, estado!.Fase);
        Assert.Equal(0, estado.Version);

        // El reintento con el mismo commandId sí se aplica: la falla no queda recordada.
        _log.FallarAlAgregar = false;
        var reintento = await servicio.EnviarAsync(id, empezar, default);
        Assert.True(reintento.Aceptado);
        Assert.Equal(Fase.Control, (await servicio.EstadoAsync(id, default))!.Fase);
    }

    [Fact]
    public async Task Un_rechazo_no_guarda_ni_publica()
    {
        var servicio = Crear();
        var id = await servicio.CrearAsync(Datos.Config, false, default);
        var pasos = _bitacora.Pasos.Count;

        var resultado = await servicio.EnviarAsync(id, new MarcarX { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default);

        Assert.False(resultado.Aceptado);
        Assert.Equal(CodigoRechazo.EstadoInvalido, resultado.Rechazo!.Codigo);
        Assert.Equal(pasos, _bitacora.Pasos.Count);
    }

    [Theory]
    [InlineData(Rol.Tablero)]
    [InlineData(Rol.Presentador)]
    public async Task R_GEN_03_tablero_y_presentador_no_mandan_comandos(Rol rol)
    {
        var servicio = Crear();
        var id = await servicio.CrearAsync(Datos.Config, false, default);

        var resultado = await servicio.EnviarAsync(id, new EmpezarPartida { CommandId = Guid.NewGuid(), Rol = rol }, default);

        Assert.Equal(CodigoRechazo.NoPermitido, resultado.Rechazo?.Codigo);
        Assert.Empty(_log.Eventos(id));
    }

    [Fact]
    public async Task El_staff_no_puede_mandar_RelojVencido()
    {
        var servicio = Crear();
        var id = await servicio.CrearAsync(Datos.Config, false, default);

        var resultado = await servicio.EnviarAsync(id, new RelojVencido("turno", 1) { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default);

        Assert.Equal(CodigoRechazo.NoPermitido, resultado.Rechazo?.Codigo);
    }

    [Fact]
    public async Task ADR_0002_cien_comandos_concurrentes_quedan_en_serie_sin_huecos()
    {
        var servicio = Crear();
        var id = await servicio.CrearAsync(Datos.Config, false, default);
        await servicio.EnviarAsync(id, new EmpezarPartida { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default);

        var resultados = await Task.WhenAll(Enumerable.Range(0, 100).Select(_ => Task.Run(() =>
            servicio.EnviarAsync(id, new MarcarX { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default))));

        Assert.All(resultados, r => Assert.True(r.Aceptado));
        Assert.Equal(Enumerable.Range(2, 100).Select(v => (long)v).Order(), resultados.Select(r => r.Version).Order());
        Assert.Equal(100, (await servicio.EstadoAsync(id, default))!.Xs);
        Assert.Equal(101, _log.Eventos(id).Count);
    }

    [Fact]
    public async Task ADR_0004_al_vencer_el_reloj_se_encola_RelojVencido_una_sola_vez()
    {
        var (servicio, programador) = CrearConRelojesReales();
        var id = await servicio.CrearAsync(Datos.Config, false, default);
        await servicio.EnviarAsync(id, new EmpezarPartida { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default);
        await servicio.EnviarAsync(id, new YaRepeti { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default);
        Assert.Equal(1, programador.Programados);

        _tiempo.Advance(TimeSpan.FromSeconds(4.9));
        await Task.Delay(50);
        Assert.Empty(_log.Eventos(id).OfType<RelojVencioFalso>());

        _tiempo.Advance(TimeSpan.FromSeconds(0.1));
        await Esperar(() => _log.Eventos(id).OfType<RelojVencioFalso>().Any());
        _tiempo.Advance(TimeSpan.FromSeconds(30));
        await Task.Delay(50);

        Assert.Single(_log.Eventos(id).OfType<RelojVencioFalso>());
        Assert.Null((await servicio.EstadoAsync(id, default))!.Reloj);
        Assert.Equal(0, programador.Programados);
    }

    [Fact]
    public async Task ADR_0004_un_reloj_cancelado_no_vence()
    {
        var (servicio, programador) = CrearConRelojesReales();
        var id = await servicio.CrearAsync(Datos.Config, false, default);
        await servicio.EnviarAsync(id, new EmpezarPartida { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default);
        await servicio.EnviarAsync(id, new YaRepeti { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default);

        await servicio.EnviarAsync(id, new Pausar { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default);
        _tiempo.Advance(TimeSpan.FromSeconds(60));
        await Task.Delay(50);

        Assert.Equal(0, programador.Programados);
        Assert.Empty(_log.Eventos(id).OfType<RelojVencioFalso>());
    }

    [Fact]
    public async Task R_PAU_05_al_recuperar_queda_en_pausa_recuperada_y_ningun_reloj_vence()
    {
        var (antes, _) = CrearConRelojesReales();
        var id = await antes.CrearAsync(Datos.Config, false, default);
        await antes.EnviarAsync(id, new EmpezarPartida { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default);
        await antes.EnviarAsync(id, new YaRepeti { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default);
        var enMemoria = await antes.EstadoAsync(id, default);
        await antes.DisposeAsync(); // "se cae el servidor"

        var (despues, programador) = CrearConRelojesReales();
        Assert.Equal(Resumen(enMemoria!), Resumen(Reconstruir(id)));
        await despues.RecuperarAsync(default);
        _tiempo.Advance(TimeSpan.FromMinutes(1));
        await Task.Delay(50);

        var estado = await despues.EstadoAsync(id, default);
        Assert.Equal(TipoPausa.Recuperada, estado!.Pausa?.Tipo);
        Assert.Equal(0, programador.Programados);
        Assert.Empty(_log.Eventos(id).OfType<RelojVencioFalso>());
        Assert.Equal(Resumen(estado), Resumen(Reconstruir(id)));
    }

    [Fact]
    public async Task R_PAU_05_recuperar_no_toca_partidas_terminadas()
    {
        var antes = Crear();
        var id = await antes.CrearAsync(Datos.Config, false, default);
        await antes.EnviarAsync(id, new TerminarPartida { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default);

        var despues = Crear();
        await despues.RecuperarAsync(default);

        Assert.Single(_log.Eventos(id));
    }

    private static object Resumen(EstadoPartida e) => (e.Fase, e.Version, e.TurnoId, e.Xs, e.Reloj, e.Pausa);

    [Fact]
    public async Task I1_un_rechazo_por_permiso_no_consulta_el_log_ni_aparta_el_commandId()
    {
        var servicio = Crear();
        var id = await servicio.CrearAsync(Datos.Config, false, default);
        var commandId = Guid.NewGuid();

        var delTablero = await servicio.EnviarAsync(id, new EmpezarPartida { CommandId = commandId, Rol = Rol.Tablero }, default);
        Assert.Equal(CodigoRechazo.NoPermitido, delTablero.Rechazo?.Codigo);
        Assert.Equal(0, _log.ConsultasDeIdempotencia);

        // El mismo commandId desde el staff se procesa: el rechazo por permiso no quedó recordado.
        var delStaff = await servicio.EnviarAsync(id, new EmpezarPartida { CommandId = commandId, Rol = Rol.Staff }, default);
        Assert.True(delStaff.Aceptado);
    }

    [Fact]
    public async Task I1_el_actor_recuerda_solo_los_ultimos_1000_resultados()
    {
        var motor = new MotorEspia();
        var servicio = Crear(motor: motor);
        var id = await servicio.CrearAsync(Datos.Config, false, default);
        var primero = Guid.NewGuid();
        await servicio.EnviarAsync(id, new MarcarX { CommandId = primero, Rol = Rol.Staff }, default);

        // Repetido mientras se recuerda: no vuelve al motor.
        await servicio.EnviarAsync(id, new MarcarX { CommandId = primero, Rol = Rol.Staff }, default);
        Assert.Equal(1, motor.Decisiones);

        for (var i = 0; i < 1000; i++)
        {
            await servicio.EnviarAsync(id, new MarcarX { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default);
        }

        var decisiones = motor.Decisiones;
        await servicio.EnviarAsync(id, new MarcarX { CommandId = primero, Rol = Rol.Staff }, default);
        Assert.Equal(decisiones + 1, motor.Decisiones);
    }

    [Fact]
    public async Task M4_tras_un_conflicto_de_version_la_partida_se_reconstruye_desde_el_log()
    {
        var servicio = Crear();
        var id = await servicio.CrearAsync(Datos.Config, false, default);
        await servicio.EnviarAsync(id, new EmpezarPartida { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default);
        _log.AgregarPorFuera(id, new XMarcadaFalsa { En = _tiempo.GetUtcNow() });

        await Assert.ThrowsAsync<ConflictoDeVersionException>(() =>
            servicio.EnviarAsync(id, new MarcarX { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default));

        var resultado = await servicio.EnviarAsync(id, new MarcarX { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default);
        Assert.True(resultado.Aceptado);
        Assert.Equal(3, resultado.Version);
        Assert.Equal(2, (await servicio.EstadoAsync(id, default))!.Xs);
    }

    [Fact]
    public async Task M5_si_Recuperar_falla_la_partida_no_queda_en_memoria_y_se_reconstruye()
    {
        var antes = Crear();
        var id = await antes.CrearAsync(Datos.Config, false, default);
        await antes.EnviarAsync(id, new EmpezarPartida { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default);

        var motor = new MotorEspia { FallarAlRecuperar = true };
        var despues = Crear(motor: motor);
        await despues.RecuperarAsync(default);
        Assert.Equal(1, motor.Creaciones);

        motor.FallarAlRecuperar = false;
        var estado = await despues.EstadoAsync(id, default);
        Assert.Equal(2, motor.Creaciones);
        Assert.Equal(Fase.Control, estado!.Fase);
    }

    [Fact]
    public async Task M6_una_partida_terminada_se_suelta_de_memoria_y_se_puede_volver_a_leer()
    {
        var motor = new MotorEspia();
        var servicio = Crear(motor: motor);
        var id = await servicio.CrearAsync(Datos.Config, false, default);
        var terminar = new TerminarPartida { CommandId = Guid.NewGuid(), Rol = Rol.Staff };
        await servicio.EnviarAsync(id, terminar, default);
        Assert.Equal([id], _publicador.Olvidadas);

        var estado = await servicio.EstadoAsync(id, default);
        Assert.Equal(Fase.Abandonada, estado!.Fase);
        Assert.Equal(2, motor.Creaciones);

        // Reintento del mismo comando: se reconoce por el log. Otro comando: rechazo del motor.
        Assert.True((await servicio.EnviarAsync(id, terminar, default)).Aceptado);
        var otro = await servicio.EnviarAsync(id, new Pausar { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default);
        Assert.Equal(CodigoRechazo.EstadoInvalido, otro.Rechazo?.Codigo);
        Assert.Single(_log.Eventos(id));
    }

    [Fact]
    public async Task Si_publicar_falla_el_comando_queda_aceptado_y_guardado()
    {
        var servicio = Crear();
        var id = await servicio.CrearAsync(Datos.Config, false, default);
        _publicador.FallarAlPublicar = true;

        var resultado = await servicio.EnviarAsync(id, new EmpezarPartida { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default);

        Assert.True(resultado.Aceptado);
        Assert.Single(_log.Eventos(id));
        Assert.Equal(Fase.Control, (await servicio.EstadoAsync(id, default))!.Fase);
    }

    [Fact]
    public async Task Si_el_motor_lanza_una_excepcion_el_siguiente_comando_funciona()
    {
        var motor = new MotorEspia();
        var servicio = Crear(motor: motor);
        var id = await servicio.CrearAsync(Datos.Config, false, default);

        motor.FallarAlDecidir = true;
        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            servicio.EnviarAsync(id, new EmpezarPartida { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default));

        motor.FallarAlDecidir = false;
        var resultado = await servicio.EnviarAsync(id, new EmpezarPartida { CommandId = Guid.NewGuid(), Rol = Rol.Staff }, default);
        Assert.True(resultado.Aceptado);
        Assert.Empty(_log.Eventos(id).Skip(1));
    }

    private EstadoPartida Reconstruir(string id)
    {
        var motor = new MotorFalso();
        return _log.Eventos(id).Aggregate(motor.Crear(id, Datos.Config, Datos.Preguntas), motor.Aplicar);
    }

    private ServicioDePartidas Crear(IProgramadorDeRelojes? relojes = null, IMotor? motor = null)
    {
        var servicio = new ServicioDePartidas(
            motor ?? new MotorFalso(),
            _log,
            relojes ?? new RelojesEspia(_bitacora),
            _publicador,
            new FuenteFija(Datos.Preguntas),
            _tiempo,
            NullLogger<ServicioDePartidas>.Instance);
        _desechables.Add(servicio);
        return servicio;
    }

    private (ServicioDePartidas Servicio, ProgramadorDeRelojes Programador) CrearConRelojesReales()
    {
        ServicioDePartidas? servicio = null;
        var programador = new ProgramadorDeRelojes(
            _tiempo,
            (id, comando) => servicio!.EnviarAsync(id, comando, default),
            NullLogger<ProgramadorDeRelojes>.Instance);
        servicio = Crear(programador);
        return (servicio, programador);
    }

    internal static async Task Esperar(Func<bool> condicion)
    {
        var limite = DateTime.UtcNow.AddSeconds(5);
        while (!condicion())
        {
            if (DateTime.UtcNow > limite)
            {
                throw new TimeoutException("La condición no se cumplió en 5 s");
            }

            await Task.Delay(10);
        }
    }

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync()
    {
        foreach (var d in _desechables)
        {
            await d.DisposeAsync();
        }
    }
}
