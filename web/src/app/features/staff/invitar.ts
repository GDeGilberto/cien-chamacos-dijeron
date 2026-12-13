import { ChangeDetectionStrategy, Component, computed, inject, OnInit, output, signal } from '@angular/core';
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
  protected readonly codigos = signal<Invitaciones | null>(null);
  protected readonly fallo = signal(false);

  protected readonly invitados = computed(() => {
    const c = this.codigos();
    if (!c) return [];
    return [
      { titulo: this.t.presentador, codigo: c.presentador, enlace: this.whatsapp('PRESENTADOR', c.presentador), principal: true },
      { titulo: this.t.arbitro, codigo: c.arbitro, enlace: this.whatsapp('ÁRBITRO', c.arbitro), principal: false },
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

  private whatsapp(papel: 'PRESENTADOR' | 'ÁRBITRO', codigo: string): string {
    return `https://wa.me/?text=${encodeURIComponent(this.t.mensaje(papel, `${location.origin}/c/${codigo}`))}`;
  }
}
