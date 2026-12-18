using System.Globalization;
using System.Security.Claims;
using System.Security.Cryptography;

namespace CienChamacos.Api.Salas;

/// <summary>Lo que se le da a la pantalla que quiere vincularse: el número y el token se muestran (número y QR) para que
/// el árbitro confirme; el secreto se queda en la pantalla y es el único que sirve para recoger la sesión.</summary>
internal sealed record VinculoNuevo(string Numero, string Token, string Secreto, int VenceEnSegundos);

internal enum EstadoDeCanje
{
    Pendiente,
    Listo,
    NoExiste,
}

/// <summary>Vínculos de proyector (ADR 0018): viven en memoria, vencen en 5 minutos y sirven una sola vez.
/// Si el servidor se reinicia se pierden los pendientes; la pantalla pide otro.</summary>
internal sealed class VinculosDeProyector(TimeProvider tiempo)
{
    public const int Maximo = 200;
    public static readonly TimeSpan Vigencia = TimeSpan.FromMinutes(5);

    private readonly Lock _turno = new();
    private readonly List<Vinculo> _pendientes = [];

    /// <summary>Null si ya hay demasiados pendientes.</summary>
    public VinculoNuevo? Pedir()
    {
        lock (_turno)
        {
            Depurar();
            if (_pendientes.Count >= Maximo)
            {
                return null;
            }

            string numero;
            do
            {
                numero = RandomNumberGenerator.GetInt32(10_000).ToString("D4", CultureInfo.InvariantCulture);
            }
            while (_pendientes.Exists(v => v.Numero == numero));

            var vinculo = new Vinculo(numero, Aleatorio(), Aleatorio(), tiempo.GetUtcNow() + Vigencia);
            _pendientes.Add(vinculo);
            return new VinculoNuevo(numero, vinculo.Token, vinculo.Secreto, (int)Vigencia.TotalSeconds);
        }
    }

    /// <summary>El árbitro autoriza la pantalla con estos datos de sesión. False si no existe, venció o ya se confirmó.</summary>
    public bool Confirmar(string? numero, string? token, IReadOnlyList<Claim> datos)
    {
        lock (_turno)
        {
            Depurar();
            var vinculo = _pendientes.Find(v => v.Datos is null && (token is { Length: > 0 } ? v.Token == token : v.Numero == numero));
            if (vinculo is null)
            {
                return false;
            }

            vinculo.Datos = datos;
            return true;
        }
    }

    /// <summary>La pantalla pregunta si ya la autorizaron. Al entregar los datos, el vínculo desaparece.</summary>
    public (EstadoDeCanje Estado, IReadOnlyList<Claim> Datos) Canjear(string? secreto)
    {
        lock (_turno)
        {
            Depurar();
            var vinculo = _pendientes.Find(v => v.Secreto == secreto);
            if (vinculo is null)
            {
                return (EstadoDeCanje.NoExiste, []);
            }

            if (vinculo.Datos is not { } datos)
            {
                return (EstadoDeCanje.Pendiente, []);
            }

            _pendientes.Remove(vinculo);
            return (EstadoDeCanje.Listo, datos);
        }
    }

    private static string Aleatorio() => Convert.ToHexString(RandomNumberGenerator.GetBytes(16));

    private void Depurar() => _pendientes.RemoveAll(v => v.Vence <= tiempo.GetUtcNow());

    private sealed class Vinculo(string numero, string token, string secreto, DateTimeOffset vence)
    {
        public string Numero { get; } = numero;

        public string Token { get; } = token;

        public string Secreto { get; } = secreto;

        public DateTimeOffset Vence { get; } = vence;

        public IReadOnlyList<Claim>? Datos { get; set; }
    }
}
