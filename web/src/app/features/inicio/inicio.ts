import { ChangeDetectionStrategy, Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { API_CUENTAS } from '../../core/api-cuentas';
import { Sesion } from '../../core/api-juego';
import { esModoDemo } from '../../core/proveedores';
import { TEXTOS } from '../../core/textos';
import { Avatar } from '../../shared/ui/avatar/avatar';
import { Logo } from '../../shared/ui/logo';

const LARGO = 6;

/** `/` y `/c/<código>`: la portada (Figma, sección 17). Se entra con el código, sin elegir qué pantalla es. */
@Component({
  selector: 'app-inicio',
  imports: [RouterLink, Logo, Avatar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-theme': 'staff' },
  templateUrl: './inicio.html',
  styleUrl: './inicio.scss',
})
export class Inicio implements OnInit {
  /** Viene en la ruta del enlace de invitación. */
  readonly codigo = input<string>();
  private readonly sesion = inject(Sesion);
  private readonly router = inject(Router);
  private readonly cuentas = inject(API_CUENTAS);

  protected readonly t = TEXTOS.inicio;
  protected readonly demo = esModoDemo();
  /** «Organizar un juego» va a entrar con cuenta si el servidor las tiene; si no, al PIN del árbitro como siempre. */
  protected readonly rutaOrganizar = signal('/staff');
  protected readonly escrito = signal('');
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly casillas = computed(() => Array.from({ length: LARGO }, (_, i) => this.escrito()[i] ?? ''));

  ngOnInit(): void {
    void this.cuentas.proveedores().then((p) => this.rutaOrganizar.set(p.correo ? '/entrar' : '/staff'));
    const delEnlace = this.codigo();
    if (!delEnlace) return;
    this.escribir(delEnlace);
    void this.entrar();
  }

  protected escribir(texto: string) {
    this.error.set(null);
    this.escrito.set(texto.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, LARGO));
  }

  protected async entrar(evento?: Event) {
    evento?.preventDefault();
    if (this.enviando()) return;
    if (this.escrito().length < LARGO) {
      this.error.set(this.t.incompleto);
      return;
    }
    this.enviando.set(true);
    const r = await this.sesion.entrarConCodigo(this.escrito());
    this.enviando.set(false);
    if (typeof r === 'object') {
      // replaceUrl: el código del enlace no se queda en el historial.
      await this.router.navigate([r.rol === 'Staff' ? '/staff' : '/presentador'], { replaceUrl: true, queryParamsHandling: 'preserve' });
      return;
    }
    this.error.set(r === 'bloqueado' ? this.t.bloqueado : r === 'incorrecto' ? this.t.incorrecto : this.t.sinRespuesta);
  }
}
