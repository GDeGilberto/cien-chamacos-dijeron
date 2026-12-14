import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { API_JUEGO, ResultadoVinculo, Sesion } from '../../core/api-juego';
import { TEXTOS } from '../../core/textos';

/** `/conectar`: el árbitro escribe el número que ve en la tele (R-SAL-10, Figma 18 · F4). El permiso lo decide el servidor. */
@Component({
  selector: 'app-conectar',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-theme': 'staff', '(document:keydown)': 'alTeclado($event)' },
  template: `
    <main>
      <a class="c-cuerpo volver" routerLink="/staff" queryParamsHandling="preserve">{{ t.volver }}</a>
      <h1 class="c-titulo">{{ t.titulo }}</h1>
      <p class="c-cuerpo instruccion">{{ t.instruccion }}</p>
      <div class="casillas" role="img" [attr.aria-label]="digitos().length + ' de 4 dígitos'">
        @for (d of casillas(); track $index) {
          <span class="casilla" [class.llena]="d" aria-hidden="true">{{ d }}</span>
        }
      </div>
      <div class="teclado">
        @for (d of teclas; track d) {
          <button type="button" class="tecla" [disabled]="enviando()" (click)="teclear(d)">{{ d }}</button>
        }
        <span></span>
        <button type="button" class="tecla" [disabled]="enviando()" (click)="teclear('0')">0</button>
        <button type="button" class="tecla" [attr.aria-label]="t.borrar" (click)="borrar()">⌫</button>
      </div>
      @if (error(); as e) {
        <p class="c-cuerpo error" role="alert">{{ e }}</p>
      }
    </main>
  `,
  styleUrls: ['../pin/pin.scss'],
  styles: `.error { color: var(--color-red-500); text-align: center; }`,
})
export class PantallaConectar {
  private readonly api = inject(API_JUEGO);
  private readonly sesion = inject(Sesion);
  private readonly router = inject(Router);
  protected readonly t = TEXTOS.conectar;
  protected readonly teclas = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
  protected readonly digitos = signal('');
  protected readonly casillas = computed(() => [0, 1, 2, 3].map((i) => this.digitos()[i] ?? ''));
  protected readonly enviando = signal(false);
  protected readonly resultado = signal<ResultadoVinculo | null>(null);
  protected readonly error = computed(() => {
    const r = this.resultado();
    return r === null || r === 'ok' ? null : this.t.errores[r];
  });

  protected teclear(d: string) {
    if (this.enviando() || this.resultado() === 'ok' || this.digitos().length >= 4) return;
    this.resultado.set(null);
    this.digitos.update((v) => v + d);
    if (this.digitos().length === 4) void this.confirmar();
  }

  protected borrar() {
    this.digitos.update((v) => v.slice(0, -1));
  }

  protected alTeclado(e: KeyboardEvent) {
    if (/^\d$/.test(e.key)) this.teclear(e.key);
    if (e.key === 'Backspace') this.borrar();
  }

  private async confirmar() {
    this.enviando.set(true);
    const r = await this.api.confirmarVinculo(this.digitos());
    this.enviando.set(false);
    this.resultado.set(r);
    if (r !== 'ok') {
      this.digitos.set('');
      return;
    }
    this.sesion.recordarPantalla();
    // Regresa solo al árbitro, que muestra el aviso. replaceUrl: «atrás» no vuelve al teclado.
    await this.router.navigate(['/staff'], { replaceUrl: true, queryParamsHandling: 'preserve', state: { pantallaConectada: true } });
  }
}
