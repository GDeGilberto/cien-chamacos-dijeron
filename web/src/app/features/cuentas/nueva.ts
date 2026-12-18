import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { API_CUENTAS, FlujoDeCuenta } from '../../core/api-cuentas';
import { TEXTOS } from '../../core/textos';
import { Avatar } from '../../shared/ui/avatar/avatar';
import { BotonStaff } from '../../shared/ui/boton-staff';
import { contrasenaValida } from '../../core/contrasena';
import { Campo, SOLO_CODIGO } from '../../shared/ui/campo';
import { ReglasContrasena } from '../../shared/ui/reglas-contrasena';

const LARGO = 6;

/** `/cuenta/nueva`: el código del correo y la contraseña nueva; después abre la sesión (Figma 17 · G3). */
@Component({
  selector: 'app-nueva-contrasena',
  imports: [RouterLink, Avatar, BotonStaff, Campo, ReglasContrasena],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-theme': 'staff' },
  templateUrl: './nueva.html',
  styleUrl: './cuenta.scss',
})
export class PantallaNuevaContrasena implements OnInit {
  private readonly api = inject(API_CUENTAS);
  private readonly router = inject(Router);
  private readonly flujo = inject(FlujoDeCuenta);

  protected readonly t = TEXTOS.cuentas;
  protected readonly volver = TEXTOS.cuentas.volver;
  protected readonly soloCodigo = SOLO_CODIGO;
  protected readonly codigo = signal('');
  protected readonly contrasena = signal('');
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);

  async ngOnInit(): Promise<void> {
    if (!this.flujo.correo) await this.router.navigate(['/cuenta/recuperar'], { replaceUrl: true });
  }

  protected escribir(texto: string) {
    this.error.set(null);
    this.codigo.set(SOLO_CODIGO(texto));
  }

  protected async enviar() {
    if (this.enviando()) return;
    this.error.set(null);
    if (this.codigo().length < LARGO || !contrasenaValida(this.contrasena())) {
      this.error.set(this.t.nueva.incorrecto);
      return;
    }
    this.enviando.set(true);
    const correo = this.flujo.correo;
    const r = await this.api.restablecer(correo, this.codigo(), this.contrasena());
    if (r !== 'ok') {
      this.enviando.set(false);
      this.error.set(r === 'bloqueado' ? this.t.bloqueado : r === 'error' ? this.t.sinRespuesta : this.t.nueva.incorrecto);
      return;
    }
    // «Guardar y entrar»: restablecer no abre sesión, así que se entra con la contraseña recién elegida.
    const sesion = await this.api.entrar(correo, this.contrasena());
    this.enviando.set(false);
    await this.router.navigate([sesion === 'ok' ? '/organizar' : '/entrar'], { replaceUrl: true });
  }
}
