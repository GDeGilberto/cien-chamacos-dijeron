import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { Router } from '@angular/router';
import { API_CUENTAS } from '../../core/api-cuentas';
import { Sesion } from '../../core/api-juego';
import { irAEntrarTrasEliminar } from '../../core/cuenta-eliminada';
import { ConfirmarEliminar } from '../usuarios/confirmar-eliminar';
import { MiCuenta, ModalCuenta } from '../usuarios/modal-cuenta';

/**
 * `/cuenta/mi-cuenta` (Figma 22 · K1, K2): «Mi cuenta» para cualquier cuenta con sesión, sin ser admin. Cambia nombre, correo y contraseña
 * y, al fondo, elimina la cuenta (R-ADM-28). Es el mismo modal que usan los admin en `/admin/cuenta`. Sin sesión de cuenta, a `/entrar`.
 */
@Component({
  selector: 'app-mi-cuenta',
  imports: [ModalCuenta, ConfirmarEliminar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-theme': 'staff' },
  template: `
    @if (yo(); as datos) {
      @if (eliminando()) {
        <app-confirmar-eliminar
          [yo]="datos"
          (cancelar)="eliminando.set(false)"
          (eliminada)="eliminada()"
          (sesionVencida)="vencida()"
        />
      } @else {
        <app-modal-cuenta
          modo="yo"
          [yo]="datos"
          (cerrar)="volver()"
          (guardado)="volver()"
          (eliminar)="eliminando.set(true)"
          (sesionVencida)="vencida()"
        />
      }
    }
  `,
  styles: `
    :host {
      display: block;
      min-height: 100dvh;
      background: var(--bg-base);
    }
  `,
})
export class PantallaMiCuenta implements OnInit {
  private readonly api = inject(API_CUENTAS);
  private readonly sesion = inject(Sesion);
  private readonly router = inject(Router);

  protected readonly yo = signal<MiCuenta | null>(null);
  protected readonly eliminando = signal(false);

  async ngOnInit(): Promise<void> {
    const datos = await this.api.yo();
    if (!datos) return this.vencida();
    this.yo.set(datos);
  }

  protected volver(): void {
    void this.router.navigateByUrl('/organizar', { replaceUrl: true });
  }

  protected vencida(): void {
    void this.router.navigateByUrl('/entrar', { replaceUrl: true });
  }

  protected eliminada(): void {
    void irAEntrarTrasEliminar(this.router, this.sesion);
  }
}
