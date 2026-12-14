import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, OnInit, signal } from '@angular/core';
import { Router } from '@angular/router';
import { API_JUEGO, Sesion } from '../../core/api-juego';
import { TEXTOS } from '../../core/textos';

/** Cada cuánto pregunta la tele. */
export const PREGUNTA_MS = 3000;
/** Cuánto aguanta sin árbitro antes de avisar: igual que la pausa automática, para no parpadear con un corte corto. */
export const SIN_ARBITRO_MS = 10_000;

/** La tele y el árbitro de acuerdo (R-SAL-12, Figma 20): espera si se cayó, y pide número si salió. */
@Component({
  selector: 'app-vigia-del-arbitro',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (esperando()) {
      <div class="velo" role="status">
        <p class="titulo">{{ t.esperando }}</p>
        <p class="detalle">{{ t.esperandoDetalle }}</p>
      </div>
    }
  `,
  styles: `
    .velo { position: fixed; inset: 0; z-index: 35; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2vh; padding: 16px; background: rgb(10 10 23 / 86%); color: var(--color-blue-200); text-align: center; }
    .titulo { font: 400 clamp(32px, 6vw, 96px)/1.1 var(--fuente-titulo); }
    .detalle { font: 700 clamp(16px, 2.4vw, 36px)/1.4 var(--fuente-texto); }
  `,
})
export class VigiaDelArbitro implements OnInit {
  private readonly api = inject(API_JUEGO);
  private readonly sesion = inject(Sesion);
  private readonly router = inject(Router);
  readonly partidaId = input<string | null>(null);
  protected readonly t = TEXTOS.pantalla;
  protected readonly esperando = signal(false);
  private desde: number | null = null;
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

  private async paso(): Promise<void> {
    try {
      const e = await this.api.estadoDeVinculo(this.partidaId());
      if (this.cerrada) return;
      if (e.vinculada) {
        this.sesion.recordarQueEsPantalla();
      } else if (this.sesion.esPantalla()) {
        this.sesion.olvidarTodo();
        await this.router.navigate(['/pantalla'], { replaceUrl: true, queryParamsHandling: 'preserve', state: { salio: true } });
        return;
      }
      this.desde = e.arbitro ? null : (this.desde ?? Date.now());
      this.esperando.set(this.desde !== null && Date.now() - this.desde >= SIN_ARBITRO_MS);
    } catch {
      // Sin respuesta no se sabe nada del árbitro: de la conexión ya avisa el tablero.
    }
    if (!this.cerrada) this.temporizador = setTimeout(() => void this.paso(), PREGUNTA_MS);
  }
}
