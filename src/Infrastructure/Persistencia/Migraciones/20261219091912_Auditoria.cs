using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CienChamacos.Infrastructure.Persistencia.Migraciones
{
    /// <inheritdoc />
    public partial class Auditoria : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "Auditoria",
                columns: table => new
                {
                    Id = table.Column<long>(type: "INTEGER", nullable: false)
                        .Annotation("Sqlite:Autoincrement", true),
                    CuandoEpochMs = table.Column<long>(type: "INTEGER", nullable: false),
                    ActorCuentaId = table.Column<string>(type: "TEXT", maxLength: 450, nullable: true),
                    ActorCorreo = table.Column<string>(type: "TEXT", maxLength: 254, nullable: true),
                    Accion = table.Column<string>(type: "TEXT", maxLength: 64, nullable: false),
                    Objetivo = table.Column<string>(type: "TEXT", maxLength: 450, nullable: true),
                    Detalle = table.Column<string>(type: "TEXT", maxLength: 500, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Auditoria", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Auditoria_CuandoEpochMs",
                table: "Auditoria",
                column: "CuandoEpochMs");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "Auditoria");
        }
    }
}
