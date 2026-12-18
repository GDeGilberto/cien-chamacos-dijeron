import { ChangeDetectionStrategy, Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { API_CUENTAS, FlujoDeCuenta } from '../../core/api-cuentas';
import { TEXTOS } from '../../core/textos';
import { Avatar } from '../../shared/ui/avatar/avatar';
import { BotonStaff } from '../../shared/ui/boton-staff';
import { contrasenaValida } from '../../core/contrasena';
import { Campo } from '../../shared/ui/campo';
import { ReglasContrasena } from '../../shared/ui/reglas-contrasena';
import { HojaLegal } from '../../shared/ui/hoja-legal';
import { PRIVACIDAD, TERMINOS, VERSION_DE_TERMINOS } from '../../core/legal';

/** `/cuenta/crear`: crear una cuenta con correo (Figma 17 · F1). El código para confirmarla llega al correo. */
@Component({
  selector: 'app-crear-cuenta',
  imports: [RouterLink, Avatar, BotonStaff, Campo, ReglasContrasena, HojaLegal],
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
  protected readonly aceptado = signal(false);
  protected readonly faltaTerminos = signal(false);
  protected readonly hoja = signal<'terminos' | 'aviso' | null>(null);
  protected readonly TERMINOS = TERMINOS;
  protected readonly PRIVACIDAD = PRIVACIDAD;
  private readonly casilla = viewChild<ElementRef<HTMLInputElement>>('casilla');
  private origenDeLaHoja: HTMLElement | null = null;

  protected marcar(valor: boolean) {
    this.aceptado.set(valor);
    if (valor) this.faltaTerminos.set(false);
  }

  protected abrirHoja(cual: 'terminos' | 'aviso', evento: Event) {
    evento.preventDefault();
    this.origenDeLaHoja = evento.currentTarget as HTMLElement;
    this.hoja.set(cual);
  }

  protected cerrarHoja() {
    this.hoja.set(null);
    this.origenDeLaHoja?.focus();
  }

  protected async enviar() {
    if (this.enviando()) return;
    this.error.set(null);
    const correo = this.correo().trim();
    const camposBien = !!this.nombre().trim() && correo.includes('@') && contrasenaValida(this.contrasena());
    this.faltaTerminos.set(!this.aceptado());
    if (!camposBien) this.error.set(this.t.crear.invalido);
    if (!camposBien || !this.aceptado()) {
      // El botón siempre se puede pulsar: si falta la casilla, se dice y el foco va a ella.
      if (camposBien) this.casilla()?.nativeElement.focus();
      return;
    }
    this.enviando.set(true);
    const r = await this.api.registrar(this.nombre().trim(), correo, this.contrasena(), VERSION_DE_TERMINOS);
    this.enviando.set(false);
    if (r === 'ok') {
      this.flujo.correo = correo;
      await this.router.navigate(['/cuenta/confirmar']);
      return;
    }
    this.error.set(r === 'invalido' ? this.t.crear.invalido : r === 'bloqueado' ? this.t.bloqueado : this.t.sinRespuesta);
  }
}
