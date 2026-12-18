using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CienChamacos.Infrastructure.Persistencia.Migraciones
{
    /// <inheritdoc />
    public partial class Salas : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "Salas",
                columns: table => new
                {
                    Id = table.Column<string>(type: "TEXT", maxLength: 32, nullable: false),
                    AnfitrionId = table.Column<string>(type: "TEXT", maxLength: 450, nullable: false),
                    Nombre = table.Column<string>(type: "TEXT", maxLength: 60, nullable: false),
                    ArbitroHuella = table.Column<string>(type: "TEXT", nullable: false),
                    ArbitroCifrado = table.Column<string>(type: "TEXT", nullable: false),
                    ArbitroVersion = table.Column<int>(type: "INTEGER", nullable: false),
                    PresentadorHuella = table.Column<string>(type: "TEXT", nullable: false),
                    PresentadorCifrado = table.Column<string>(type: "TEXT", nullable: false),
                    PresentadorVersion = table.Column<int>(type: "INTEGER", nullable: false),
                    CreadaEpochMs = table.Column<long>(type: "INTEGER", nullable: false),
                    CerradaEpochMs = table.Column<long>(type: "INTEGER", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Salas", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "Secretos",
                columns: table => new
                {
                    Nombre = table.Column<string>(type: "TEXT", nullable: false),
                    Cifrado = table.Column<string>(type: "TEXT", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Secretos", x => x.Nombre);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Salas_AnfitrionId",
                table: "Salas",
                column: "AnfitrionId",
                unique: true,
                filter: "\"CerradaEpochMs\" IS NULL");

            migrationBuilder.CreateIndex(
                name: "IX_Salas_ArbitroHuella",
                table: "Salas",
                column: "ArbitroHuella",
                unique: true,
                filter: "\"CerradaEpochMs\" IS NULL");

            migrationBuilder.CreateIndex(
                name: "IX_Salas_PresentadorHuella",
                table: "Salas",
                column: "PresentadorHuella",
                unique: true,
                filter: "\"CerradaEpochMs\" IS NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "Salas");

            migrationBuilder.DropTable(
                name: "Secretos");
        }
    }
}
