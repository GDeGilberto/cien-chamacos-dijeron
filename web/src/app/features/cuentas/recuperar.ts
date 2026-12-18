import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { API_CUENTAS, FlujoDeCuenta } from '../../core/api-cuentas';
import { TEXTOS } from '../../core/textos';
import { Avatar } from '../../shared/ui/avatar/avatar';
import { BotonStaff } from '../../shared/ui/boton-staff';
import { Campo } from '../../shared/ui/campo';

/** `/cuenta/recuperar`: pedir el código para elegir otra contraseña (Figma 17 · G2). */
@Component({
  selector: 'app-recuperar-cuenta',
  imports: [RouterLink, Avatar, BotonStaff, Campo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-theme': 'staff' },
  templateUrl: './recuperar.html',
  styleUrl: './cuenta.scss',
})
export class PantallaRecuperarCuenta {
  private readonly api = inject(API_CUENTAS);
  private readonly router = inject(Router);
  private readonly flujo = inject(FlujoDeCuenta);

  protected readonly t = TEXTOS.cuentas;
  protected readonly volver = TEXTOS.cuentas.volver;
  protected readonly correo = signal(this.flujo.correo);
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async enviar() {
    if (this.enviando()) return;
    this.error.set(null);
    const correo = this.correo().trim();
    if (!correo.includes('@')) {
      this.error.set(this.t.crear.invalido);
      return;
    }
    this.enviando.set(true);
    const r = await this.api.olvide(correo);
    this.enviando.set(false);
    if (r === 'ok') {
      // El servidor responde igual exista o no la cuenta: nunca dice cuál es el caso.
      this.flujo.correo = correo;
      await this.router.navigate(['/cuenta/nueva']);
      return;
    }
    this.error.set(r === 'bloqueado' ? this.t.bloqueado : this.t.sinRespuesta);
  }
}
