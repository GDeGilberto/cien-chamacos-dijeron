import { AfterViewInit, ChangeDetectionStrategy, Component, computed, ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Sesion } from '../../core/api-juego';
import { AvisoPantalla } from '../../core/conexion-juego';
import { TEXTOS } from '../../core/textos';
import { Aviso } from '../../shared/ui/aviso';

/** P-STF-01 / P-PRE-01: PIN de 4 dígitos con teclado propio. */
@Component({
  selector: 'app-pin',
  imports: [Aviso, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[attr.data-theme]': 'tema()' },
  templateUrl: './pin.html',
  styleUrl: './pin.scss',
})
export class PantallaPin implements AfterViewInit {
  private readonly principal = viewChild.required<ElementRef<HTMLElement>>('principal');
  readonly rol = input<'Staff' | 'Presentador'>('Staff');
  private readonly sesion = inject(Sesion);
  private readonly router = inject(Router);

  protected readonly t = TEXTOS.pin;
  protected readonly volver = TEXTOS.salir.volver;
  protected readonly sinConectar = TEXTOS.conexion.sinConectar;
  protected readonly digitos = signal('');
  protected readonly enviando = signal(false);
  protected readonly error = signal<AvisoPantalla | null>(null);
  protected readonly tema = computed(() => (this.rol() === 'Staff' ? 'staff' : 'presentador'));
  protected readonly casillas = computed(() => [0, 1, 2, 3].map((i) => i < this.digitos().length));
  protected readonly rolTexto = computed(() => (this.rol() === 'Staff' ? TEXTOS.staff.rol : TEXTOS.presentador.rol));
  protected readonly teclas = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  /** Foco al entrar: se puede teclear el PIN de inmediato (y el lector de pantalla anuncia la pantalla). */
  ngAfterViewInit(): void {
    this.principal().nativeElement.focus();
  }

  protected teclear(d: string) {
    if (this.enviando() || this.digitos().length >= 4) return;
    this.error.set(null);
    this.digitos.update((v) => v + d);
    if (this.digitos().length === 4) void this.entrar();
  }

  protected borrar() {
    this.digitos.update((v) => v.slice(0, -1));
  }

  protected alTeclado(e: KeyboardEvent) {
    if (/^\d$/.test(e.key)) this.teclear(e.key);
    if (e.key === 'Backspace') this.borrar();
  }

  private async entrar() {
    this.enviando.set(true);
    const r = await this.sesion.entrar(this.rol(), this.digitos());
    this.enviando.set(false);
    if (r === 'ok') {
      // Es la misma URL: sin 'reload' Angular la ignora y canMatch no se vuelve a evaluar (H-01).
      await this.router.navigateByUrl(this.rol() === 'Staff' ? '/staff' : '/presentador', { onSameUrlNavigation: 'reload' });
      return;
    }
    this.digitos.set('');
    this.error.set(
      r === 'bloqueado'
        ? { tipo: 'Rechazado', titulo: this.t.bloqueado, detalle: this.t.bloqueadoDetalle }
        : r === 'incorrecto'
          ? { tipo: 'Rechazado', titulo: this.t.incorrecto, detalle: this.t.incorrectoDetalle }
          : { tipo: 'Error', titulo: TEXTOS.errorRed.titulo, detalle: null },
    );
  }
}
