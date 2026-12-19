using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CienChamacos.Infrastructure.Persistencia.Migraciones
{
    /// <inheritdoc />
    public partial class ContrasenaTemporal : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "TemporalVenceEpochMs",
                table: "AspNetUsers",
                type: "INTEGER",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "TemporalVenceEpochMs",
                table: "AspNetUsers");
        }
    }
}
