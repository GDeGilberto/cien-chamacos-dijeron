using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace CienChamacos.Infrastructure.Persistencia;

/// <summary>Para <c>dotnet ef</c> (migraciones y bundle). La cadena real la da <c>efbundle --connection</c>.</summary>
public sealed class FabricaDeDiseno : IDesignTimeDbContextFactory<JuegoDbContext>
{
    public JuegoDbContext CreateDbContext(string[] args) =>
        new(new DbContextOptionsBuilder<JuegoDbContext>()
            .UseSqlite("Data Source=diseno.db")
            .AddInterceptors(new PragmasSqlite())
            .Options);
}
