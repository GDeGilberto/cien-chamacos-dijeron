import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { API_JUEGO, Sesion } from '../../core/api-juego';
import { TEXTOS } from '../../core/textos';
import { Logo } from '../../shared/ui/logo';

/** Cada cuánto se pregunta si el árbitro ya la confirmó. */
export const CONSULTA_MS = 2000;

/** `/pantalla`: la tele muestra un número y espera a que un árbitro lo confirme (R-SAL-10, Figma 18 · F2). */
@Component({
  selector: 'app-pantalla',
  imports: [Logo, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-theme': 'staff' },
  template: `
    <a class="c-cuerpo volver" routerLink="/" queryParamsHandling="preserve">{{ t.volver }}</a>
    <main>
      <app-logo />
      <h1 class="c-titulo">{{ t.titulo }}</h1>
      @if (salioElArbitro) {
        <p class="c-cuerpo-grande" role="status">{{ t.salio }}</p>
      }
      <p class="c-cuerpo-grande">{{ t.instruccion }}</p>
      @if (numero(); as n) {
        <p class="numero" aria-live="polite">{{ n }}</p>
      } @else {
        <p class="c-cuerpo-grande" role="status">{{ fallo() ? t.error : t.pidiendo }}</p>
      }
      <p class="c-cuerpo apoyo">{{ t.sinArbitro }}</p>
    </main>
  `,
  styles: `
    :host { display: block; min-height: 100dvh; padding: 16px; background: var(--bg-base); color: var(--text-primary); text-align: center; }
    .volver { display: inline-flex; float: left; align-items: center; min-height: 44px; color: var(--text-secondary); text-decoration: none; }
    main { display: flex; flex-direction: column; align-items: center; gap: 16px; clear: both; }
    .numero { font: 400 clamp(80px, 20vw, 220px)/1 var(--fuente-titulo); letter-spacing: 0.15em; color: var(--text-accent); }
    .apoyo { color: var(--text-secondary); }
  `,
})
export class PantallaVincular implements OnInit {
  private readonly api = inject(API_JUEGO);
  private readonly sesion = inject(Sesion);
  private readonly router = inject(Router);
  protected readonly t = TEXTOS.pantalla;
  /** Llegó aquí porque el árbitro cerró su sesión (R-SAL-12). */
  protected readonly salioElArbitro = history.state?.salio === true;
  protected readonly numero = signal<string | null>(null);
  protected readonly fallo = signal(false);
  private secreto: string | null = null;
  private temporizador: ReturnType<typeof setTimeout> | undefined;
  private cerrada = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.cerrada = true;
      clearTimeout(this.temporizador);
    });
  }

  ngOnInit(): void {
    void this.paso();
  }

  /** Pide un número o pregunta por el que ya se muestra, y se programa otra vez. */
  private async paso(): Promise<void> {
    try {
      if (this.secreto === null) {
        const v = await this.api.pedirVinculo();
        this.secreto = v.secreto;
        this.numero.set(v.numero);
      } else {
        const r = await this.api.canjearVinculo(this.secreto);
        if (r === 'listo') {
          // La cookie de la pantalla reemplaza a la de cualquier rol que hubiera en este navegador.
          this.sesion.olvidarTodo();
          this.sesion.recordarQueEsPantalla();
          await this.router.navigate(['/tablero'], { replaceUrl: true, queryParamsHandling: 'preserve' });
          return;
        }
        if (r === 'vencido') {
          this.secreto = null;
          this.numero.set(null);
        }
      }
      this.fallo.set(false);
    } catch {
      this.fallo.set(true);
    }
    if (!this.cerrada) this.temporizador = setTimeout(() => void this.paso(), CONSULTA_MS);
  }
}
