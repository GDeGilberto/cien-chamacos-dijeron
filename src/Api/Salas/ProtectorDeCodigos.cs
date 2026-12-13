using System.Security.Cryptography;
using System.Text;
using CienChamacos.Application;
using CienChamacos.Infrastructure.Persistencia;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;

namespace CienChamacos.Api.Salas;

/// <summary>Cifra los códigos con Data Protection y calcula su HMAC con una llave propia, creada la primera vez y
/// guardada cifrada en la base (ADR 0018). Sin las llaves de Data Protection del volumen no se puede leer nada.</summary>
internal sealed class ProtectorDeCodigos(IDbContextFactory<JuegoDbContext> fabrica, IDataProtectionProvider proveedor)
    : IProtectorDeCodigos, IDisposable
{
    private const string NombreDeLaLlave = "hmac-codigos-de-sala";

    private readonly IDataProtector _protector = proveedor.CreateProtector("CienChamacos.Salas.Codigos");
    private readonly SemaphoreSlim _turno = new(1, 1);
    private byte[]? _llave;

    public async Task<string> HuellaAsync(string codigo, CancellationToken ct) =>
        Convert.ToHexString(HMACSHA256.HashData(await LlaveAsync(ct), Encoding.UTF8.GetBytes(codigo)));

    public string Cifrar(string codigo) => _protector.Protect(codigo);

    public string Descifrar(string cifrado) => _protector.Unprotect(cifrado);

    public void Dispose() => _turno.Dispose();

    private async Task<byte[]> LlaveAsync(CancellationToken ct)
    {
        if (_llave is not null)
        {
            return _llave;
        }

        await _turno.WaitAsync(ct);
        try
        {
            if (_llave is null)
            {
                await using var db = await fabrica.CreateDbContextAsync(ct);
                var fila = await db.Secretos.SingleOrDefaultAsync(s => s.Nombre == NombreDeLaLlave, ct);
                if (fila is null)
                {
                    fila = new SecretoFila
                    {
                        Nombre = NombreDeLaLlave,
                        Cifrado = _protector.Protect(Convert.ToBase64String(RandomNumberGenerator.GetBytes(32))),
                    };
                    db.Secretos.Add(fila);
                    await db.SaveChangesAsync(ct);
                }

                _llave = Convert.FromBase64String(_protector.Unprotect(fila.Cifrado));
            }

            return _llave;
        }
        finally
        {
            _turno.Release();
        }
    }
}
