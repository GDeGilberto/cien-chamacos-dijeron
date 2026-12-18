import { ChangeDetectionStrategy, Component, computed, inject, input, OnInit, output, signal } from '@angular/core';
import { API_JUEGO, Invitaciones } from '../../core/api-juego';
import { TEXTOS } from '../../core/textos';

/** A4 · Invitar (Figma, sección 17): los códigos del presentador y de otro árbitro, con envío por WhatsApp. */
@Component({
  selector: 'app-invitar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './invitar.html',
  styleUrl: './invitar.scss',
})
export class Invitar implements OnInit {
  private readonly api = inject(API_JUEGO);
  protected readonly t = TEXTOS.invitar;
  readonly volver = output<void>();
  /** Ya hay una pantalla grande conectada: en vez de los pasos para conectarla se dice que está lista (A4c). */
  readonly pantallaViva = input(false);
  protected readonly codigos = signal<Invitaciones | null>(null);
  protected readonly fallo = signal(false);
  /** El rol cuyo código se está por cambiar (pide confirmar). */
  protected readonly cambiando = signal<'arbitro' | 'presentador' | null>(null);
  protected readonly falloCambio = signal(false);

  protected readonly invitados = computed(() => {
    const c = this.codigos();
    if (!c) return [];
    return [
      { titulo: this.t.presentador, codigo: c.presentador, enlace: this.whatsapp('PRESENTADOR', c.presentador), rol: 'presentador' as const, principal: true },
      { titulo: this.t.arbitro, codigo: c.arbitro, enlace: this.whatsapp('ÁRBITRO', c.arbitro), rol: 'arbitro' as const, principal: false },
    ];
  });

  ngOnInit(): void {
    void this.pedir();
  }

  protected async pedir() {
    this.fallo.set(false);
    try {
      this.codigos.set(await this.api.invitaciones());
    } catch {
      this.fallo.set(true);
    }
  }

  protected async confirmarCambio() {
    const rol = this.cambiando();
    if (!rol) return;
    this.falloCambio.set(false);
    try {
      this.codigos.set(await this.api.cambiarCodigo(rol));
      this.cambiando.set(null);
    } catch {
      this.falloCambio.set(true);
    }
  }

  private whatsapp(papel: 'PRESENTADOR' | 'ÁRBITRO', codigo: string): string {
    return `https://wa.me/?text=${encodeURIComponent(this.t.mensaje(papel, `${location.origin}/c/${codigo}`))}`;
  }
}
