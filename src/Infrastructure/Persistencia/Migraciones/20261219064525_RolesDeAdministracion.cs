using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CienChamacos.Infrastructure.Persistencia.Migraciones
{
    /// <inheritdoc />
    public partial class RolesDeAdministracion : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "Rol",
                table: "AspNetUsers",
                type: "INTEGER",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.CreateIndex(
                name: "IX_AspNetUsers_Rol",
                table: "AspNetUsers",
                column: "Rol",
                unique: true,
                filter: "\"Rol\" = 2");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_AspNetUsers_Rol",
                table: "AspNetUsers");

            migrationBuilder.DropColumn(
                name: "Rol",
                table: "AspNetUsers");
        }
    }
}
