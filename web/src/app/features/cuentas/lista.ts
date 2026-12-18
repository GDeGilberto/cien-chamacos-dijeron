import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Sesion } from '../../core/api-juego';
import { TEXTOS } from '../../core/textos';
import { Avatar } from '../../shared/ui/avatar/avatar';
import { BotonStaff } from '../../shared/ui/boton-staff';

/**
 * `/organizar`: la cuenta ya entró; aquí se abre su sala, este aparato pasa a ser el árbitro de ella y se sigue a las pantallas
 * de control que ya existen (A3 y A4 del Figma). Si la sesión de la cuenta ya no vale, se vuelve a `/entrar`.
 */
@Component({
  selector: 'app-cuenta-lista',
  imports: [Avatar, BotonStaff],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-theme': 'staff' },
  template: `
    <main>
      <app-avatar [estado]="fallo() ? 'ay' : 'feliz'" [tamano]="110" />
      <h1 class="c-titulo">{{ t.lista.titulo }}</h1>
      @if (fallo()) {
        <p class="c-cuerpo error" role="alert">{{ t.sinRespuesta }}</p>
        <app-boton-staff tipo="siguiente" (pulsar)="abrir()">{{ t.lista.reintentar }}</app-boton-staff>
      }
    </main>
  `,
  styleUrl: './cuenta.scss',
})
export class PantallaCuentaLista implements OnInit {
  private readonly sesion = inject(Sesion);
  private readonly router = inject(Router);

  protected readonly t = TEXTOS.cuentas;
  protected readonly fallo = signal(false);

  ngOnInit(): void {
    void this.abrir();
  }

  protected async abrir() {
    this.fallo.set(false);
    const r = await this.sesion.entrarComoDueno();
    if (r === 'ok') {
      // Es la misma URL que pudo haber visitado antes: 'reload' hace que canMatch se vuelva a evaluar (H-01).
      await this.router.navigateByUrl('/staff', { replaceUrl: true, onSameUrlNavigation: 'reload' });
    } else if (r === 'incorrecto') {
      await this.router.navigate(['/entrar'], { replaceUrl: true });
    } else {
      this.fallo.set(true);
    }
  }
}
