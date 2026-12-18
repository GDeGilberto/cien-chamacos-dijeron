import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { API_CUENTAS, FlujoDeCuenta } from '../../core/api-cuentas';
import { TEXTOS } from '../../core/textos';
import { Avatar } from '../../shared/ui/avatar/avatar';
import { BotonStaff } from '../../shared/ui/boton-staff';
import { Campo, SOLO_CODIGO } from '../../shared/ui/campo';

const LARGO = 6;

/** `/cuenta/confirmar`: el código de 6 números que llegó al correo (Figma 17 · F2). */
@Component({
  selector: 'app-confirmar-cuenta',
  imports: [RouterLink, Avatar, BotonStaff, Campo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-theme': 'staff' },
  templateUrl: './confirmar.html',
  styleUrl: './cuenta.scss',
})
export class PantallaConfirmarCuenta implements OnInit {
  private readonly api = inject(API_CUENTAS);
  private readonly router = inject(Router);
  private readonly flujo = inject(FlujoDeCuenta);

  protected readonly t = TEXTOS.cuentas;
  protected readonly volver = TEXTOS.cuentas.volver;
  protected readonly soloCodigo = SOLO_CODIGO;
  protected readonly correo = this.flujo.correo;
  protected readonly codigo = signal('');
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly aviso = signal<string | null>(null);

  async ngOnInit(): Promise<void> {
    // Sin correo (se recargó la página, o se llegó por un enlace) no hay a qué confirmar: se empieza otra vez.
    if (!this.correo) await this.router.navigate(['/cuenta/crear'], { replaceUrl: true });
  }

  protected escribir(texto: string) {
    this.error.set(null);
    this.aviso.set(null);
    this.codigo.set(SOLO_CODIGO(texto));
    // Con el sexto número ya no hace falta tocar «Confirmar».
    if (this.codigo().length === LARGO) void this.enviar();
  }

  protected async enviar() {
    if (this.enviando()) return;
    this.error.set(null);
    if (this.codigo().length < LARGO) {
      this.error.set(this.t.confirmar.incorrecto);
      return;
    }
    this.enviando.set(true);
    const r = await this.api.confirmar(this.correo, this.codigo());
    this.enviando.set(false);
    if (r === 'ok') {
      await this.router.navigate(['/organizar'], { replaceUrl: true });
      return;
    }
    this.error.set(r === 'bloqueado' ? this.t.bloqueado : r === 'error' ? this.t.sinRespuesta : this.t.confirmar.incorrecto);
  }

  protected async otro() {
    if (this.enviando()) return;
    this.error.set(null);
    this.aviso.set(null);
    const r = await this.api.reenviar(this.correo);
    if (r === 'ok') this.aviso.set(this.t.confirmar.otroEnviado);
    else this.error.set(r === 'bloqueado' ? this.t.bloqueado : this.t.sinRespuesta);
  }
}
