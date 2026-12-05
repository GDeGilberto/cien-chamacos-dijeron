/** Distancia máxima (px) que puede moverse el dedo para que cuente como toque y no como arrastre. */
export const TOLERANCIA_TOQUE_PX = 10;

/**
 * Distingue un toque de un arrastre (scroll) en pantallas táctiles.
 * Cuenta como toque si se suelta (`pointerup`) sin moverse más de 10 px, sin `pointercancel` y sin scroll
 * de por medio. Así, deslizar la lista de respuestas no manda comandos por accidente.
 */
export class DetectorDeToque {
  private inicio: { id: number; x: number; y: number } | null = null;
  private readonly alScroll = () => this.cancelar();

  /** Devuelve true si empezó un toque (botón principal). */
  abajo(e: PointerEvent): boolean {
    if (e.button !== 0) return false;
    this.inicio = { id: e.pointerId, x: e.clientX, y: e.clientY };
    globalThis.addEventListener?.('scroll', this.alScroll, { capture: true, passive: true });
    return true;
  }

  /** Devuelve false si el movimiento ya convirtió el toque en arrastre. */
  mover(e: PointerEvent): boolean {
    const i = this.inicio;
    if (!i || i.id !== e.pointerId) return !!i;
    if (Math.hypot(e.clientX - i.x, e.clientY - i.y) > TOLERANCIA_TOQUE_PX) this.cancelar();
    return !!this.inicio;
  }

  /** Devuelve true si fue un toque válido. */
  arriba(e: PointerEvent): boolean {
    const i = this.inicio;
    this.cancelar();
    if (!i || i.id !== e.pointerId) return false;
    return Math.hypot(e.clientX - i.x, e.clientY - i.y) <= TOLERANCIA_TOQUE_PX;
  }

  get activo(): boolean {
    return this.inicio !== null;
  }

  cancelar() {
    this.inicio = null;
    globalThis.removeEventListener?.('scroll', this.alScroll, { capture: true });
  }
}
