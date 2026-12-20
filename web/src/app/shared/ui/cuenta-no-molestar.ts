import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { RelojServidor } from '../../core/reloj-servidor';

/** R-SAL-16: «9:42», lo que falta para que termine «No molestar» (hora del servidor). Se actualiza solo. */
@Component({
  selector: 'app-cuenta-no-molestar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '{{ texto() }}',
})
export class CuentaNoMolestar {
  private readonly reloj = inject(RelojServidor);
  readonly hastaMs = input.required<number>();
  private readonly tic = signal(Date.now());
  protected readonly texto = computed(() => {
    this.tic();
    const s = Math.max(0, Math.ceil((this.hastaMs() - this.reloj.ahora()) / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  });

  constructor() {
    const id = setInterval(() => this.tic.set(Date.now()), 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(id));
  }
}
