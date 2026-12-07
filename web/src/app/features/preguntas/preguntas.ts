import { ChangeDetectionStrategy, ChangeDetectorRef, Component, computed, ElementRef, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { API_JUEGO, Sesion } from '../../core/api-juego';
import { CambioPregunta, coincide, ListaPreguntas, PreguntaGuardada, ResultadoImportacion, ResultadoOrden } from '../../core/preguntas';
import { TEXTOS } from '../../core/textos';
import { BotonStaff } from '../../shared/ui/boton-staff';
import { EditorPregunta } from './editor-pregunta';
import { ImportarPreguntas } from './importar-preguntas';

type Vista = { tipo: 'lista' } | { tipo: 'editor'; pregunta: PreguntaGuardada | null } | { tipo: 'importar' };

/** `/staff/preguntas` (D-40): ver, agregar, editar, eliminar, importar y exportar las preguntas del juego. Solo staff. */
@Component({
  selector: 'app-preguntas',
  imports: [FormsModule, RouterLink, BotonStaff, EditorPregunta, ImportarPreguntas],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-theme': 'staff' },
  templateUrl: './preguntas.html',
  styleUrl: './preguntas.scss',
})
export class PantallaPreguntas implements OnInit, OnDestroy {
  private readonly api = inject(API_JUEGO);
  private readonly sesion = inject(Sesion);
  private readonly router = inject(Router);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly t = TEXTOS.preguntas;

  protected readonly estado = signal<'cargando' | 'listo' | 'error'>('cargando');
  protected readonly lista = signal<ListaPreguntas | null>(null);
  protected readonly busqueda = signal('');
  protected readonly categoriaFiltro = signal('');
  protected readonly vista = signal<Vista>({ tipo: 'lista' });
  /** Resultado de la última acción (guardar, eliminar, importar, exportar). */
  protected readonly aviso = signal<{ texto: string; error: boolean } | null>(null);
  protected readonly exportando = signal(false);
  /** Hay un cambio de orden viajando al servidor (D-42): mientras tanto no se ordena. */
  protected readonly guardandoOrden = signal(false);
  protected readonly confirmandoRevolver = signal(false);
  protected readonly revolviendo = signal(false);
  /** Id de la pregunta que se está arrastrando. */
  protected readonly arrastrando = signal<string | null>(null);
  /** Texto para los lectores de pantalla cuando una pregunta cambia de lugar. */
  protected readonly anuncio = signal('');
  private arrastre: { id: string; pointerId: number; anterior: ListaPreguntas; y: number } | null = null;
  private autoDesplazar = 0;

  protected readonly preguntas = computed(() => this.lista()?.preguntas ?? []);
  protected readonly total = computed(() => this.preguntas().length);
  protected readonly minimo = computed(() => this.lista()?.minimoParaEmpezar ?? 8);
  protected readonly pocas = computed(() => this.estado() === 'listo' && this.total() < this.minimo());
  protected readonly categorias = computed(() =>
    [...new Set(this.preguntas().map((p) => p.categoria))].sort((a, b) => a.localeCompare(b, 'es')),
  );
  protected readonly visibles = computed(() => {
    const cat = this.categoriaFiltro();
    return this.preguntas().filter((p) => (!cat || p.categoria === cat) && coincide(p, this.busqueda()));
  });
  protected readonly hayFiltro = computed(() => !!this.busqueda().trim() || !!this.categoriaFiltro());
  /** Solo se ordena la lista completa: con un filtro los lugares no son contiguos (D-42). */
  protected readonly puedeOrdenar = computed(() => !this.hayFiltro() && this.total() > 1 && !this.guardandoOrden() && !this.revolviendo());
  /** Posición real de cada pregunta en el banco (la que verá el juego), aunque la lista esté filtrada. */
  protected readonly posiciones = computed(() => new Map(this.preguntas().map((p, i) => [p.id, i + 1])));

  ngOnInit(): void {
    void this.cargar();
  }

  protected async cargar() {
    try {
      this.lista.set(await this.api.preguntas());
      this.estado.set('listo');
      // Si la categoría filtrada desapareció (se editó o eliminó la última), se quita el filtro.
      if (this.categoriaFiltro() && !this.categorias().includes(this.categoriaFiltro())) this.categoriaFiltro.set('');
    } catch (e) {
      if (this.esDeSesion(e)) return this.sesionVencida();
      this.estado.set('error');
    }
  }

  protected abrirEditor(pregunta: PreguntaGuardada | null) {
    this.aviso.set(null);
    this.vista.set({ tipo: 'editor', pregunta });
  }

  protected abrirImportar() {
    this.aviso.set(null);
    this.vista.set({ tipo: 'importar' });
  }

  protected volver() {
    this.vista.set({ tipo: 'lista' });
  }

  protected async guardada(c: CambioPregunta) {
    this.avisar(this.t.guardada(c.pregunta.id), c.advertencia);
    this.volver();
    await this.cargar();
  }

  protected async eliminada(c: CambioPregunta) {
    this.avisar(this.t.eliminada(c.pregunta.id), c.advertencia);
    this.volver();
    await this.cargar();
  }

  protected async importada(r: ResultadoImportacion) {
    this.avisar(this.t.importada(r.validas), r.advertencia);
    this.volver();
    await this.cargar();
  }

  protected async exportar() {
    if (this.exportando()) return;
    this.exportando.set(true);
    try {
      const csv = await this.api.exportarPreguntas();
      // El BOM hace que Excel abra bien los acentos; el lector del servidor lo ignora al importar.
      const url = URL.createObjectURL(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }));
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = 'preguntas.csv';
      enlace.click();
      URL.revokeObjectURL(url);
      this.aviso.set({ texto: this.t.exportada, error: false });
    } catch (e) {
      if (this.esDeSesion(e)) return this.sesionVencida();
      this.aviso.set({ texto: this.t.errorExportar, error: true });
    } finally {
      this.exportando.set(false);
    }
  }

  // ---- Orden manual (D-42): asa de arrastre, flechas subir/bajar y teclado ----

  /** Mueve una pregunta `delta` lugares (botones y teclado). */
  protected async mover(id: string, delta: number) {
    if (!this.puedeOrdenar()) return;
    const actual = this.preguntas();
    const de = actual.findIndex((p) => p.id === id);
    const a = Math.min(actual.length - 1, Math.max(0, de + delta));
    if (de < 0 || de === a) return;
    const anterior = this.lista()!;
    this.ponerOrden(moverElemento(actual, de, a));
    await this.guardarOrden(anterior, id, delta < 0 ? 'subir' : 'bajar');
  }

  protected alTecladoDelAsa(ev: KeyboardEvent, id: string) {
    const delta = ev.key === 'ArrowUp' ? -1 : ev.key === 'ArrowDown' ? 1 : 0;
    if (!delta) return;
    ev.preventDefault();
    void this.mover(id, delta);
  }

  protected alPresionarAsa(ev: PointerEvent, id: string) {
    if (!this.puedeOrdenar() || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    ev.preventDefault();
    (ev.currentTarget as HTMLElement).setPointerCapture?.(ev.pointerId); // sin él (pruebas) el arrastre sigue por el elemento
    this.arrastre = { id, pointerId: ev.pointerId, anterior: this.lista()!, y: ev.clientY };
    this.arrastrando.set(id);
    this.autoDesplazar = requestAnimationFrame(() => this.desplazarAlBorde());
  }

  protected alMoverAsa(ev: PointerEvent) {
    const a = this.arrastre;
    if (!a || a.pointerId !== ev.pointerId) return;
    a.y = ev.clientY;
    const filas = [...this.host.nativeElement.querySelectorAll<HTMLElement>('li[data-fila]')];
    let destino = filas.length - 1; // la fila (hueco) sobre la que está el puntero; más abajo de todas, la última
    for (let i = 0; i < filas.length; i++) {
      const r = filas[i].getBoundingClientRect();
      if (ev.clientY < r.top + r.height) {
        destino = i;
        break;
      }
    }
    const de = this.preguntas().findIndex((p) => p.id === a.id);
    if (destino === de || destino < 0) return;
    this.ponerOrden(moverElemento(this.preguntas(), de, destino));
    this.cdr.detectChanges(); // el DOM ya tiene que estar en su lugar para el siguiente movimiento
  }

  protected async alSoltarAsa(ev: PointerEvent) {
    const a = this.arrastre;
    if (!a || a.pointerId !== ev.pointerId) return;
    this.terminarArrastre();
    const cambio = a.anterior.preguntas.some((p, i) => p.id !== this.preguntas()[i]?.id);
    if (cambio) await this.guardarOrden(a.anterior, a.id, 'asa');
  }

  /** Cancelar (Esc, o el sistema le quita el puntero): todo vuelve a como estaba. */
  protected cancelarArrastre(ev?: Event) {
    const a = this.arrastre;
    if (!a) return;
    if (ev instanceof KeyboardEvent && ev.key !== 'Escape') return;
    this.terminarArrastre();
    this.lista.set(a.anterior);
  }

  protected async revolver() {
    if (this.revolviendo() || this.hayFiltro()) return;
    this.revolviendo.set(true);
    try {
      this.adoptar(await this.api.revolverPreguntas());
      this.confirmandoRevolver.set(false);
      this.aviso.set({ texto: this.t.revueltas, error: false });
    } catch (e) {
      if (this.esDeSesion(e)) return this.sesionVencida();
      this.confirmandoRevolver.set(false);
      this.aviso.set({ texto: this.t.errorRevolver, error: true });
    } finally {
      this.revolviendo.set(false);
    }
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.autoDesplazar);
  }

  /** Persiste el orden que ya se ve (actualización optimista). Si el servidor lo rechaza vuelve al orden anterior. */
  private async guardarOrden(anterior: ListaPreguntas, id: string, como: 'subir' | 'bajar' | 'asa') {
    this.guardandoOrden.set(true);
    this.aviso.set(null);
    try {
      this.adoptar(await this.api.ordenarPreguntas(this.preguntas().map((p) => p.id)));
      const posicion = this.posiciones().get(id) ?? 0;
      this.anuncio.set(this.t.movida(id, posicion, this.total()));
    } catch (e) {
      if (this.esDeSesion(e)) return this.sesionVencida();
      this.lista.set(anterior);
      if ((e as { estado?: number } | null)?.estado === 409) {
        this.aviso.set({ texto: this.t.ordenDesactualizado, error: true });
        void this.cargar();
      } else {
        this.aviso.set({ texto: this.t.errorOrden, error: true });
      }
    } finally {
      this.guardandoOrden.set(false);
      this.cdr.detectChanges();
      if (como !== 'asa') this.enfocar(id, como);
    }
  }

  private ponerOrden(preguntas: PreguntaGuardada[]) {
    this.lista.update((l) => (l ? { ...l, preguntas } : l));
  }

  /** Lo que devuelve el servidor es la verdad: el orden guardado en el archivo. */
  private adoptar(r: ResultadoOrden) {
    this.lista.update((l) => (l ? { ...l, preguntas: r.preguntas, total: r.total, advertencia: r.advertencia } : l));
  }

  private terminarArrastre() {
    cancelAnimationFrame(this.autoDesplazar);
    this.arrastre = null;
    this.arrastrando.set(null);
  }

  /** Mientras se arrastra, el borde de la pantalla desplaza la página para llegar a las filas lejanas. */
  private desplazarAlBorde() {
    const a = this.arrastre;
    if (!a) return;
    const borde = 72;
    const paso = a.y < borde ? -14 : a.y > window.innerHeight - borde ? 14 : 0;
    if (paso) window.scrollBy(0, paso);
    this.autoDesplazar = requestAnimationFrame(() => this.desplazarAlBorde());
  }

  /** Devuelve el foco al botón que se tocó (la fila cambió de lugar); si ya no puede, al contrario. */
  private enfocar(id: string, como: 'subir' | 'bajar') {
    const raiz = this.host.nativeElement;
    const botones = [`[data-mover="${como}"][data-pregunta="${id}"]`, `[data-mover="${como === 'subir' ? 'bajar' : 'subir'}"][data-pregunta="${id}"]`];
    for (const s of botones) {
      const b = raiz.querySelector<HTMLButtonElement>(s);
      if (b && !b.disabled) {
        b.focus();
        return;
      }
    }
  }

  protected limpiarFiltros() {
    this.busqueda.set('');
    this.categoriaFiltro.set('');
  }

  /** La cookie venció o el PIN cambió: se olvida la sesión y se vuelve al PIN (igual que `vigilarPermiso`). */
  protected sesionVencida() {
    this.sesion.olvidar('Staff');
    void this.router.navigateByUrl('/staff/preguntas', { onSameUrlNavigation: 'reload' });
  }

  private avisar(texto: string, advertencia: string | null) {
    this.aviso.set({ texto: advertencia ? `${texto} ${advertencia}.` : texto, error: false });
  }

  private esDeSesion(e: unknown): boolean {
    const estado = (e as { estado?: number } | null)?.estado;
    return estado === 401 || estado === 403;
  }
}

function moverElemento<T>(lista: readonly T[], de: number, a: number): T[] {
  const copia = [...lista];
  const [x] = copia.splice(de, 1);
  copia.splice(a, 0, x);
  return copia;
}
