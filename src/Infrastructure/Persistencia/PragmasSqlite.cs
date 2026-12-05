using System.Data.Common;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace CienChamacos.Infrastructure.Persistencia;

/// <summary>Aplica los PRAGMA del ADR 0006 cada vez que se abre una conexión.</summary>
public sealed class PragmasSqlite : DbConnectionInterceptor
{
    public const string Sql = "PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA synchronous=NORMAL;";

    public override void ConnectionOpened(DbConnection connection, ConnectionEndEventData eventData)
    {
        ArgumentNullException.ThrowIfNull(connection);
        using var comando = connection.CreateCommand();
        comando.CommandText = Sql;
        comando.ExecuteNonQuery();
    }

    public override async Task ConnectionOpenedAsync(
        DbConnection connection,
        ConnectionEndEventData eventData,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(connection);
        await using var comando = connection.CreateCommand();
        comando.CommandText = Sql;
        await comando.ExecuteNonQueryAsync(cancellationToken);
    }
}
