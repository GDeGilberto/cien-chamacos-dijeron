import { AfterViewInit, Directive, ElementRef, inject, OnDestroy, output } from '@angular/core';

const ENFOCABLES = 'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), select, [tabindex]:not([tabindex="-1"])';

/**
 * Diálogo accesible: al abrir mueve el foco adentro, lo atrapa con Tab/Shift+Tab, Escape emite `cerrar`
 * y al cerrarse regresa el foco a donde estaba.
 */
@Directive({
  selector: '[appDialogo]',
  host: { '(keydown)': 'tecla($event)' },
})
export class Dialogo implements AfterViewInit, OnDestroy {
  readonly cerrar = output<void>();
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly previo = document.activeElement as HTMLElement | null;

  ngAfterViewInit(): void {
    // El contenido puede montarse un instante después (por ejemplo, botones dentro de @if).
    queueMicrotask(() => {
      const primero = this.enfocables()[0] ?? this.el;
      if (primero === this.el && !this.el.hasAttribute('tabindex')) this.el.setAttribute('tabindex', '-1');
      primero.focus();
    });
  }

  ngOnDestroy(): void {
    if (this.previo?.isConnected) this.previo.focus();
  }

  protected tecla(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.stopPropagation();
      this.cerrar.emit();
      return;
    }
    if (e.key !== 'Tab') return;
    const lista = this.enfocables();
    if (!lista.length) return e.preventDefault();
    const primero = lista[0];
    const ultimo = lista[lista.length - 1];
    if (e.shiftKey && document.activeElement === primero) {
      e.preventDefault();
      ultimo.focus();
    } else if (!e.shiftKey && document.activeElement === ultimo) {
      e.preventDefault();
      primero.focus();
    }
  }

  private enfocables(): HTMLElement[] {
    return [...this.el.querySelectorAll<HTMLElement>(ENFOCABLES)];
  }
}
