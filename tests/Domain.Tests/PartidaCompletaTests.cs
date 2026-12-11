using System.Text.Json;
using System.Text.RegularExpressions;

namespace CienChamacos.Domain.Tests;

/// <summary>Partida de 4 rondas de punta a punta: empate 138 – 138, desempate con 2 preguntas y sorteo.</summary>
public partial class PartidaCompletaTests
{
    private static readonly Guid SemillaMoneda = Guid.Parse("0b6a4f3e-2d1c-4b5a-8e9f-102030405060");

    /// <summary>Guion de la partida. Solo usa números de respuesta, así sirve con cualquier banco de preguntas.</summary>
    private static Juego Jugar(Juego j)
    {
        j.Y(C.Empezar()).Siguiente();

        // Ronda 1 (×1): "Otra vez", aviso del R5, más tiempo, atajo de la #1 (deshecho y repetido).
        // A se lleva 30 tras un robo fallado (el staff corrige a B y vuelve a A).
        j.Y(C.OtraVez()).En(0).Y(C.Primero(Equipo.A)).Vence().Y(C.MasTiempo()).Y(C.Cara(1)).Y(C.Deshacer()).Y(C.Cara(1));
        j.Y(C.YaRepeti()).Y(C.X()).Y(C.YaRepeti()).Vence().Y(C.MasTiempo()).Y(C.Repetida()).Y(C.X());
        j.Y(C.X()).Vence().Y(C.Robo(null)).Y(C.Corregir(Equipo.B)).Y(C.Corregir(Equipo.A)).Siguiente();

        // Ronda 2 (×1): fallan los dos, muerte súbita: A vuelve a fallar y B gana con la #1; pausa, deshacer y robo con repetida. B se lleva 30.
        j.MuerteSubita().Y(C.Cara(null)).Y(C.Cara(1));
        j.Y(C.YaRepeti()).Y(C.Pausar()).Y(C.Reanudar()).Y(C.X()).Y(C.X()).Y(C.Deshacer()).Y(C.X()).Y(C.X());
        j.Y(C.RepetidaRobo()).Y(C.Robo(null)).Siguiente();

        // Ronda 3 (×2): A con TAMALES y PONCHE = 108; reinicio del servidor durante el robo.
        j.Y(C.Primero(Equipo.A)).Y(C.Cara(1)).Y(C.Revelar(2)).Y(C.Deshacer()).Y(C.Revelar(2)).Y(C.X()).Y(C.X()).Y(C.X());
        j.Recupera().Y(C.Reanudar()).Y(C.Robo(null)).Siguiente();

        // Ronda 4 (×3): B dice PONCHE, A dice POZOLE: control B con 108. Empate 138 – 138.
        j.Y(C.Primero(Equipo.B)).Y(C.Cara(2)).Y(C.Cara(4)).Y(C.X()).Y(C.X()).Y(C.X());
        j.Y(C.Robo(null)).Siguiente();

        // Desempate: dos preguntas sin acierto y volado.
        j.LlegaAlTope().LlegaAlTope().Y(C.Moneda(SemillaMoneda));
        return j;
    }

    [Fact]
    public void Partida_de_4_rondas_con_desempate_y_sorteo()
    {
        var marcadores = new List<Marcador>();
        var j = Juego.Nuevo();
        j.DespuesDeAplicar = x =>
        {
            if (x.Log[^1] is RondaCerrada)
            {
                marcadores.Add(x.Estado.Marcador);
            }
        };

        Jugar(j);

        Assert.Equal([new(30, 0), new(30, 30), new(138, 30), new(138, 138)], marcadores);
        var e = j.Estado;
        Assert.Equal(Fase.Terminada, e.Fase);
        Assert.Equal(Moneda.Lanzar(SemillaMoneda), e.Ganador);
        Assert.Equal(FormaDeGanar.Moneda, e.FormaDeGanar);
        Assert.Equal(new Marcador(138, 138), e.Marcador);
        Assert.Equal(["P1", "P2", "P3", "P4", "P7", "P8"], e.Usadas);
        Assert.Contains("La moneda decidió", j.Presentador.Guion);
    }

    [Fact]
    public void Invariante_reconstruir_el_log_serializado_da_el_mismo_estado_en_cada_paso()
    {
        var j = Juego.Nuevo();
        var pasos = 0;
        j.DespuesDeAplicar = x =>
        {
            pasos++;
            var reconstruido = x.Log.Select(RoundTrip).Aggregate(x.Inicial, x.Motor.Aplicar);
            Assert.Equal(Json(x.Estado), Json(reconstruido));
            Assert.Equal(x.Log.Count, x.Estado.Version);
        };

        Jugar(j);

        Assert.True(pasos >= 70, $"pasos = {pasos}");
    }

    [Fact]
    public void Anti_fuga_el_tablero_nunca_trae_respuestas_sin_revelar()
    {
        var j = Juego.Nuevo(preguntas: Datos.BancoCentinela());
        var vistas = new HashSet<string>();
        var revisadas = 0;
        void Revisar(Juego x)
        {
            // Solo se permiten las reveladas AHORA: tras un Deshacer, la respuesta vuelve a estar oculta.
            var e = x.Estado;
            var permitidas = (e.Pregunta?.Respuestas ?? [])
                .Where(r => e.Reveladas.Contains(r.Numero) || e.RestantesMostradas.Contains(r.Numero))
                .Select(r => r.Texto)
                .ToHashSet();
            vistas.UnionWith(permitidas);

            var json = JsonSerializer.Serialize(x.Tablero);
            foreach (Match m in Centinela().Matches(json))
            {
                Assert.Contains(m.Value, permitidas);
            }

            var pregunta = e.Pregunta?.Texto;
            if (pregunta is not null && !e.PreguntaMostrada)
            {
                Assert.DoesNotContain(pregunta, json, StringComparison.Ordinal);
            }

            revisadas++;
        }

        j.DespuesDeAplicar = Revisar;
        j.AntesDeMandar = (x, _) => Revisar(x);

        Jugar(j);

        Assert.True(revisadas >= 140, $"revisadas = {revisadas}");
        Assert.Contains("ZZZ-P1-R6", vistas); // las restantes de la ronda 1 se revelaron (R-BAN-03)
    }

    [Fact]
    public void Comandos_permitidos_coinciden_con_lo_que_acepta_Decidir()
    {
        var j = Juego.Nuevo();
        var revisados = 0;
        j.AntesDeMandar = (x, comando) =>
        {
            var permitidos = x.Staff.ComandosPermitidos;
            var turnoDeLaVista = x.Staff.Comun.TurnoId;
            foreach (var candidato in Proyector.Candidatos(x.Estado))
            {
                var aceptado = x.Motor.Decidir(x.Estado, candidato with { TurnoId = turnoDeLaVista }, x.Ahora).Aceptado;
                Assert.Equal(aceptado, permitidos.Contains(candidato.GetType().Name));

                // Con el turno de una vista vieja, lo que estaba permitido se rechaza como obsoleto (ADR 0010).
                var viejo = x.Motor.Decidir(x.Estado, candidato with { TurnoId = turnoDeLaVista - 1 }, x.Ahora);
                if (aceptado)
                {
                    Assert.Equal(CodigoRechazo.TurnoObsoleto, viejo.Rechazo?.Codigo);
                }
            }

            if (comando.Rol == Rol.Staff)
            {
                Assert.Contains(comando.GetType().Name, permitidos);
                revisados++;
            }
        };

        Jugar(j);

        Assert.True(revisados >= 70, $"revisados = {revisados}");
    }

    [Fact]
    public void Los_eventos_se_serializan_con_System_Text_Json_sin_perder_datos()
    {
        var j = Jugar(Juego.Nuevo());
        var tipos = j.Log.Select(e => e.GetType()).Distinct().ToList();

        foreach (var evento in j.Log)
        {
            Assert.Equal(Json(evento), Json(RoundTrip(evento)));
        }

        Assert.True(tipos.Count >= 30, $"Solo se usaron {tipos.Count} tipos de evento");
        var todos = typeof(EventoJuego).Assembly.GetTypes().Where(t => t.IsSubclassOf(typeof(EventoJuego))).ToList();
        // Los que esta partida no produce tienen sus propias pruebas de regla.
        string[] noUsados = [nameof(CambioDePreguntaPedido), nameof(MarcadorAjustado), nameof(ModoManualCambiado),
            nameof(MuerteSubitaContinuada), nameof(PartidaAbandonada), nameof(PreguntaEnTableroCambiada), nameof(PreguntasSeAgotaron)];
        Assert.Equal(noUsados, todos.Except(tipos).Select(t => t.Name).Order(StringComparer.Ordinal));
    }

    private static string Json(object valor) => JsonSerializer.Serialize(valor, valor.GetType());

    /// <summary>Como lo haría el log en SQLite: JSON + nombre de tipo.</summary>
    private static EventoJuego RoundTrip(EventoJuego evento)
    {
        var json = JsonSerializer.Serialize(evento, evento.GetType());
        return (EventoJuego)JsonSerializer.Deserialize(json, evento.GetType())!;
    }

    [GeneratedRegex("ZZZ-P\\d+-R\\d+")]
    private static partial Regex Centinela();
}
