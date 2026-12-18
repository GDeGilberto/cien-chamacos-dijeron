import { ChangeDetectionStrategy, Component, DestroyRef, inject, InjectionToken, input, OnInit, signal } from '@angular/core';
import { Router } from '@angular/router';
import { API_JUEGO, Sesion } from '../../core/api-juego';
import { TEXTOS } from '../../core/textos';

/** Cada cuánto pregunta la tele. */
export const PREGUNTA_MS = 3000;
/** Cuánto aguanta sin árbitro antes de avisar: igual que la pausa automática, para no parpadear con un corte corto. */
export const SIN_ARBITRO_MS = 10_000;

/** La conexión del tablero lleva la sesión con la que abrió: con otra hay que volver a cargar. */
export const RECARGAR = new InjectionToken<() => void>('recargar', { providedIn: 'root', factory: () => () => location.reload() });

/** La tele y el árbitro de acuerdo (R-SAL-12, Figma 20): espera si se cayó, y pide número si salió. */
@Component({
  selector: 'app-vigia-del-arbitro',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (esperando()) {
      <div class="velo" role="status">
        <p class="titulo">{{ t.esperando }}</p>
        <p class="detalle">{{ t.esperandoDetalle }}</p>
        @if (numero(); as n) {
          <p class="otro">{{ t.otroCelular }}</p>
          <p class="numero">{{ n }}</p>
        }
      </div>
    }
  `,
  styles: `
    .velo { position: fixed; inset: 0; z-index: 35; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2vh; padding: 16px; background: rgb(10 10 23 / 86%); color: var(--color-blue-200); text-align: center; }
    .titulo { font: 400 clamp(32px, 6vw, 96px)/1.1 var(--fuente-titulo); }
    .detalle { font: 700 clamp(16px, 2.4vw, 36px)/1.4 var(--fuente-texto); }
    .otro { margin-top: 3vh; font: 700 clamp(14px, 1.8vw, 28px)/1.4 var(--fuente-texto); }
    .numero { font: 400 clamp(48px, 9vw, 140px)/1 var(--fuente-titulo); letter-spacing: 0.15em; color: var(--text-accent); }
  `,
})
export class VigiaDelArbitro implements OnInit {
  private readonly api = inject(API_JUEGO);
  private readonly sesion = inject(Sesion);
  private readonly router = inject(Router);
  private readonly recargar = inject(RECARGAR);
  readonly partidaId = input<string | null>(null);
  protected readonly t = TEXTOS.pantalla;
  protected readonly esperando = signal(false);
  /** Mientras espera, también ofrece un número: el primer celular puede no volver. */
  protected readonly numero = signal<string | null>(null);
  private secreto: string | null = null;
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
      } else if (e.tableroLibre === false && !this.sesion.esPantalla()) {
        // Este servidor no deja ver el juego sin vincular: a pedir número.
        await this.router.navigate(['/pantalla'], { replaceUrl: true, queryParamsHandling: 'preserve' });
        return;
      } else if (this.sesion.esPantalla()) {
        this.sesion.olvidarTodo();
        await this.router.navigate(['/pantalla'], { replaceUrl: true, queryParamsHandling: 'preserve', state: { salio: true } });
        return;
      }
      this.desde = e.arbitro ? null : (this.desde ?? Date.now());
      this.esperando.set(this.desde !== null && Date.now() - this.desde >= SIN_ARBITRO_MS);
      if (await this.ofrecerNumero()) return;
    } catch {
      // Sin respuesta no se sabe nada del árbitro: de la conexión ya avisa el tablero.
    }
    if (!this.cerrada) this.temporizador = setTimeout(() => void this.paso(), PREGUNTA_MS);
  }

  /** Pide o revisa el número de la espera; true si otro árbitro lo confirmó y la tele se recarga con su juego. */
  private async ofrecerNumero(): Promise<boolean> {
    if (!this.esperando()) {
      this.secreto = null;
      this.numero.set(null);
      return false;
    }

    if (this.secreto === null) {
      const v = await this.api.pedirVinculo();
      this.secreto = v.secreto;
      this.numero.set(v.numero);
      return false;
    }

    const r = await this.api.canjearVinculo(this.secreto);
    if (r === 'listo') {
      this.sesion.olvidarTodo();
      this.sesion.recordarQueEsPantalla();
      this.recargar();
      return true;
    }
    if (r === 'vencido') {
      this.secreto = null;
      this.numero.set(null);
    }
    return false;
  }
}
