import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { Router } from '@angular/router';
import { API_CUENTAS, FlujoDeCuenta } from '../../core/api-cuentas';
import { contrasenaValida } from '../../core/contrasena';
import { TEXTOS } from '../../core/textos';
import { Avatar } from '../../shared/ui/avatar/avatar';
import { BotonStaff } from '../../shared/ui/boton-staff';
import { Campo } from '../../shared/ui/campo';
import { ReglasContrasena } from '../../shared/ui/reglas-contrasena';

/**
 * `/cuenta/temporal`: el superadmin entró con la contraseña temporal que le llegó por correo y aquí elige una propia (R-ADM-02,
 * Figma 22 · J2). Hasta guardarla no hay sesión: el servidor no la da con la temporal.
 */
@Component({
  selector: 'app-cambiar-temporal',
  imports: [Avatar, BotonStaff, Campo, ReglasContrasena],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-theme': 'staff' },
  templateUrl: './temporal.html',
  styleUrl: './cuenta.scss',
})
export class PantallaCambiarTemporal implements OnInit {
  private readonly api = inject(API_CUENTAS);
  private readonly router = inject(Router);
  private readonly flujo = inject(FlujoDeCuenta);

  protected readonly t = TEXTOS.cuentas;
  protected readonly nueva = signal('');
  protected readonly repite = signal('');
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);

  async ngOnInit(): Promise<void> {
    // Sin la temporal en memoria (se recargó la página) no hay nada que cambiar: se vuelve a entrar.
    if (!this.flujo.correo || !this.flujo.temporal) await this.router.navigate(['/entrar'], { replaceUrl: true });
  }

  protected async enviar() {
    if (this.enviando()) return;
    this.error.set(null);
    if (!contrasenaValida(this.nueva()) || this.nueva() === this.flujo.temporal) {
      this.error.set(this.t.temporal.noSirve);
      return;
    }
    if (this.nueva() !== this.repite()) {
      this.error.set(this.t.temporal.noIguales);
      return;
    }
    this.enviando.set(true);
    const r = await this.api.cambiarTemporal(this.flujo.correo, this.flujo.temporal, this.nueva());
    this.enviando.set(false);
    if (r === 'ok') {
      this.flujo.temporal = '';
      await this.router.navigate(['/organizar'], { replaceUrl: true });
      return;
    }
    this.error.set(r === 'bloqueado' ? this.t.bloqueado : r === 'error' ? this.t.sinRespuesta : this.t.temporal.noSirve);
  }

  protected async salir() {
    this.flujo.temporal = '';
    await this.router.navigate(['/'], { replaceUrl: true });
  }
}
