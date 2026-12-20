import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { ConexionJuego } from '../../core/conexion-juego';
import { RelojServidor } from '../../core/reloj-servidor';
import { TEXTOS } from '../../core/textos';
import { Avatar } from './avatar/avatar';
import { BotonStaff } from './boton-staff';

/** Tiempo en que los botones del aviso no responden, para que un toque que ya iba en camino no conteste por quien lo recibe. */
export const ANTI_TOQUE_MS = 700;

/**
 * R-SAL-13 (Figma 21 · I1 a I4): lo que se ve cuando otro celular quiere el mismo rol.
 * - Al que ya está: hoja «¿Dejar entrar a otro celular?» con cuenta regresiva (I1).
 * - Al que pide entrar: pantalla completa esperando, rechazado, cerrado u ocupado (I2, I3, I3b).
 * - Al que sacaron: «Ya cediste el control» (I4).
 */
@Component({
  selector: 'app-entrada-de-celular',
  imports: [Avatar, BotonStaff],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './entrada-de-celular.html',
  styleUrl: './entrada-de-celular.scss',
})
export class EntradaDeCelular {
  protected readonly c = inject(ConexionJuego);
  private readonly reloj = inject(RelojServidor);
  private readonly router = inject(Router);
  protected readonly t = TEXTOS.entrada;

  private readonly ahora = signal(Date.now());
  private readonly desdeSolicitud = signal(0);
  private readonly botonNo = viewChild<ElementRef<HTMLElement>>('no');

  protected readonly rol = computed(() => this.t.rol[this.c.rolDeEntrada() ?? 'Staff']);
  protected readonly listo = computed(() => this.ahora() - this.desdeSolicitud() >= ANTI_TOQUE_MS);
  protected readonly segundosDelAviso = computed(() => {
    const s = this.c.solicitud();
    return s ? Math.max(0, Math.ceil((s.venceMs - (this.ahora() + this.reloj.desfaseMs())) / 1000)) : 0;
  });
  protected readonly segundosDeEspera = computed(() => {
    const e = this.c.entrada();
    return e.fase === 'esperando' ? Math.max(0, Math.ceil((e.venceMs - (this.ahora() + this.reloj.desfaseMs())) / 1000)) : 0;
  });
  protected readonly faltaParaOtraVez = computed(() => {
    const e = this.c.entrada();
    return e.fase === 'rechazado' ? Math.max(0, Math.ceil((e.hastaMs - this.ahora()) / 1000)) : 0;
  });
  protected readonly cuentaOtraVez = computed(() => {
    const s = this.faltaParaOtraVez();
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  });

  /** R-SAL-16: lo que falta (hora del servidor) para que termine el «No molestar» del que está. */
  protected readonly faltaNoAtiende = computed(() => {
    const e = this.c.entrada();
    return e.fase === 'noAtiende' ? Math.max(0, Math.ceil((e.hastaMs - (this.ahora() + this.reloj.desfaseMs())) / 1000)) : 0;
  });
  protected readonly cuentaNoAtiende = computed(() => {
    const s = this.faltaNoAtiende();
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  });

  constructor() {
    const reloj = setInterval(() => this.ahora.set(Date.now()), 250);
    inject(DestroyRef).onDestroy(() => clearInterval(reloj));
    // Al llegar el aviso: arranca la espera anti-toque y vibra un poco.
    effect(() => {
      if (!this.c.solicitud()) return;
      this.desdeSolicitud.set(Date.now());
      navigator.vibrate?.(200);
    });
    // Cuando los botones ya responden, el foco va a la opción segura («No permitir»): un botón apagado no puede tenerlo.
    effect(() => {
      if (this.c.solicitud() && this.listo()) setTimeout(() => this.botonNo()?.nativeElement.querySelector('button')?.focus());
    });
  }

  protected responder(permitir: boolean) {
    void this.c.responderSolicitud(permitir);
  }

  /** R-SAL-16: activa «No molestar» y, como el aviso ya está en pantalla, contesta «No permitir» a este pedido. */
  protected async noMolestar() {
    await this.c.noMolestar(true);
    await this.c.responderSolicitud(false);
  }

  protected async cancelar() {
    await this.c.cancelarEspera();
    await this.salir();
  }

  protected salir() {
    return this.router.navigate(['/'], { replaceUrl: true });
  }
}
