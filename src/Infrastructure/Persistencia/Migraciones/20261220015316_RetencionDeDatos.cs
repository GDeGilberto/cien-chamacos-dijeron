using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CienChamacos.Infrastructure.Persistencia.Migraciones
{
    /// <inheritdoc />
    public partial class RetencionDeDatos : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "AvisoDeBorradoEpochMs",
                table: "AspNetUsers",
                type: "INTEGER",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "UltimoAccesoEpochMs",
                table: "AspNetUsers",
                type: "INTEGER",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "AvisoDeBorradoEpochMs",
                table: "AspNetUsers");

            migrationBuilder.DropColumn(
                name: "UltimoAccesoEpochMs",
                table: "AspNetUsers");
        }
    }
}
