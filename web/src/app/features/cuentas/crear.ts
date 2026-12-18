import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { API_CUENTAS, FlujoDeCuenta } from '../../core/api-cuentas';
import { TEXTOS } from '../../core/textos';
import { Avatar } from '../../shared/ui/avatar/avatar';
import { BotonStaff } from '../../shared/ui/boton-staff';
import { contrasenaValida } from '../../core/contrasena';
import { Campo } from '../../shared/ui/campo';
import { ReglasContrasena } from '../../shared/ui/reglas-contrasena';

/** `/cuenta/crear`: crear una cuenta con correo (Figma 17 · F1). El código para confirmarla llega al correo. */
@Component({
  selector: 'app-crear-cuenta',
  imports: [RouterLink, Avatar, BotonStaff, Campo, ReglasContrasena],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-theme': 'staff' },
  templateUrl: './crear.html',
  styleUrl: './cuenta.scss',
})
export class PantallaCrearCuenta {
  private readonly api = inject(API_CUENTAS);
  private readonly router = inject(Router);
  private readonly flujo = inject(FlujoDeCuenta);

  protected readonly t = TEXTOS.cuentas;
  protected readonly volver = TEXTOS.cuentas.volver;
  protected readonly nombre = signal('');
  protected readonly correo = signal(this.flujo.correo);
  protected readonly contrasena = signal('');
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async enviar() {
    if (this.enviando()) return;
    this.error.set(null);
    const correo = this.correo().trim();
    if (!this.nombre().trim() || !correo.includes('@') || !contrasenaValida(this.contrasena())) {
      this.error.set(this.t.crear.invalido);
      return;
    }
    this.enviando.set(true);
    const r = await this.api.registrar(this.nombre().trim(), correo, this.contrasena());
    this.enviando.set(false);
    if (r === 'ok') {
      this.flujo.correo = correo;
      await this.router.navigate(['/cuenta/confirmar']);
      return;
    }
    this.error.set(r === 'invalido' ? this.t.crear.invalido : r === 'bloqueado' ? this.t.bloqueado : this.t.sinRespuesta);
  }
}
