import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { API_CUENTAS, FlujoDeCuenta } from '../../core/api-cuentas';
import { TEXTOS } from '../../core/textos';
import { Avatar } from '../../shared/ui/avatar/avatar';
import { BotonStaff } from '../../shared/ui/boton-staff';
import { Campo } from '../../shared/ui/campo';
import { Toast } from '../../shared/ui/toast';
import { AVISO_CUENTA_ELIMINADA } from '../../core/cuenta-eliminada';

/** `/entrar`: entrar con correo y contraseña (Figma 17 · A2 y, con el aviso, G1). */
@Component({
  selector: 'app-entrar-cuenta',
  imports: [RouterLink, Avatar, BotonStaff, Campo, Toast],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-theme': 'staff' },
  templateUrl: './entrar.html',
  styleUrl: './cuenta.scss',
})
export class PantallaEntrarCuenta implements OnInit {
  private readonly api = inject(API_CUENTAS);
  private readonly router = inject(Router);
  private readonly flujo = inject(FlujoDeCuenta);

  protected readonly t = TEXTOS.cuentas;
  protected readonly volver = TEXTOS.cuentas.volver;
  protected readonly correo = signal(this.flujo.correo);
  protected readonly contrasena = signal('');
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);
  /** El botón de Google solo sale si el servidor lo tiene configurado (hoy no). */
  protected readonly conGoogle = signal(false);
  /** Figma 22 · K3: venimos de eliminar la cuenta; el aviso se quita solo a los 4 segundos. */
  protected readonly cuentaEliminada = signal(
    (history.state as { aviso?: string } | null)?.aviso === AVISO_CUENTA_ELIMINADA,
  );

  async ngOnInit(): Promise<void> {
    if (this.cuentaEliminada()) setTimeout(() => this.cuentaEliminada.set(false), 4000);
    const p = await this.api.proveedores();
    // Sin cuentas en este servidor no hay nada que hacer aquí: «Organizar un juego» sigue yendo al PIN.
    if (!p.correo) await this.router.navigate(['/'], { replaceUrl: true });
    this.conGoogle.set(p.google);
  }

  protected async enviar() {
    if (this.enviando()) return;
    this.error.set(null);
    if (!this.correo().trim() || !this.contrasena()) {
      this.error.set(this.t.entrar.noCoincide);
      return;
    }
    this.enviando.set(true);
    const r = await this.api.entrar(this.correo().trim(), this.contrasena());
    this.enviando.set(false);
    if (r === 'ok') {
      await this.router.navigate(['/organizar'], { replaceUrl: true });
      return;
    }
    if (r === 'debeCambiar') {
      // La contraseña temporal del superadmin: se cambia en la pantalla siguiente, sin sesión todavía (R-ADM-02).
      this.flujo.correo = this.correo().trim();
      this.flujo.temporal = this.contrasena();
      await this.router.navigate(['/cuenta/temporal'], { replaceUrl: true });
      return;
    }
    this.error.set(
      r === 'bloqueado'
        ? this.t.bloqueado
        : r === 'error'
          ? this.t.sinRespuesta
          : this.t.entrar.noCoincide,
    );
  }

  /** La entrada con Google necesita el Client ID de Google Cloud; mientras el servidor no lo tenga, el botón no se muestra. */
  protected google() {
    this.error.set(this.t.sinRespuesta);
  }

  protected guardarCorreo() {
    this.flujo.correo = this.correo().trim();
  }
}
