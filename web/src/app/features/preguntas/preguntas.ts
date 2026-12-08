import { ChangeDetectionStrategy, ChangeDetectorRef, Component, computed, effect, ElementRef, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { API_JUEGO, Sesion } from '../../core/api-juego';
import { CambioPregunta, coincide, ListaPreguntas, PreguntaGuardada, ResultadoImportacion, ResultadoOrden } from '../../core/preguntas';
import { TEXTOS } from '../../core/textos';
import { BotonStaff } from '../../shared/ui/boton-staff';
import { Toast } from '../../shared/ui/toast';
import { AccionesPreguntas } from './acciones-preguntas';
import { EditorPregunta } from './editor-pregunta';
import { ImportarPreguntas } from './importar-preguntas';
import { PLANTILLA_CSV } from './plantilla-csv';

type Vista = { tipo: 'lista' } | { tipo: 'editor'; pregunta: PreguntaGuardada | null } | { tipo: 'importar' };

/** `/staff/preguntas` (D-40): ver, agregar, editar, eliminar, importar y exportar las preguntas del juego. Solo staff. */
@Component({
  selector: 'app-preguntas',
  imports: [FormsModule, RouterLink, BotonStaff, Toast, EditorPregunta, ImportarPreguntas, AccionesPreguntas],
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
  /** Categorías marcadas en el filtro; vacío = todas. */
  protected readonly categoriasFiltro = signal<string[]>([]);
  protected readonly vista = signal<Vista>({ tipo: 'lista' });
  /** Resultado de la última acción (guardar, eliminar, importar, exportar). */
  protected readonly aviso = signal<{ texto: string; error: boolean } | null>(null);
  protected readonly exportando = signal(false);
  /** Hoja de Acciones abierta (P-STF-53): importar, exportar y descargar plantilla. */
  protected readonly menuAcciones = signal(false);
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
    const cats = this.categoriasFiltro();
    return this.preguntas().filter((p) => (!cats.length || cats.includes(p.categoria)) && coincide(p, this.busqueda()));
  });
  protected readonly hayFiltro = computed(() => !!this.busqueda().trim() || this.categoriasFiltro().length > 0);
  /** Se ordena lo que se ve: con un filtro, las preguntas visibles se reacomodan entre los lugares que ya ocupaban (D-42). */
  protected readonly puedeOrdenar = computed(() => this.visibles().length > 1 && !this.guardandoOrden() && !this.revolviendo());
  /** Texto de ayuda sobre el orden: dentro de la categoría elegida o de lo que muestra el filtro. */
  protected readonly ayudaOrden = computed(() => {
    if (!this.hayFiltro()) return this.t.ordenAyuda;
    const cats = this.categoriasFiltro();
    return cats.length === 1 && !this.busqueda().trim() ? this.t.ordenaEnCategoria(cats[0]) : this.t.ordenaEnFiltro;
  });
  /** Posición real de cada pregunta en el banco (la que verá el juego), aunque la lista esté filtrada. */
  protected readonly posiciones = computed(() => new Map(this.preguntas().map((p, i) => [p.id, i + 1])));

  private temporizadorAviso: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    // El aviso es un toast: se descarta solo (más tiempo si es un error) y también se puede cerrar.
    effect(() => {
      const a = this.aviso();
      clearTimeout(this.temporizadorAviso);
      if (a) this.temporizadorAviso = setTimeout(() => this.aviso.set(null), a.error ? 8000 : 5000);
    });
  }

  ngOnInit(): void {
    void this.cargar();
  }

  protected async cargar() {
    try {
      this.lista.set(await this.api.preguntas());
      this.estado.set('listo');
      // Las categorías filtradas que desaparecieron (se editó o eliminó la última pregunta) se quitan del filtro.
      const vigentes = this.categoriasFiltro().filter((c) => this.categorias().includes(c));
      if (vigentes.length !== this.categoriasFiltro().length) this.categoriasFiltro.set(vigentes);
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

  /** Baja un CSV al equipo. El BOM hace que Excel abra bien los acentos; el lector del servidor lo ignora al importar. */
  private descargar(csv: string, nombre: string) {
    const url = URL.createObjectURL(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }));
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = nombre;
    enlace.click();
    URL.revokeObjectURL(url);
  }

  protected descargarPlantilla() {
    this.menuAcciones.set(false);
    this.descargar(PLANTILLA_CSV, 'plantilla-preguntas.csv');
    this.aviso.set({ texto: this.t.plantillaLista, error: false });
  }

  protected importarDesdeAcciones() {
    this.menuAcciones.set(false);
    this.abrirImportar();
  }

  protected async exportarDesdeAcciones() {
    this.menuAcciones.set(false);
    await this.exportar();
  }

  protected async exportar() {
    if (this.exportando()) return;
    this.exportando.set(true);
    try {
      this.descargar(await this.api.exportarPreguntas(), 'preguntas.csv');
      this.aviso.set({ texto: this.t.exportada, error: false });
    } catch (e) {
      if (this.esDeSesion(e)) return this.sesionVencida();
      this.aviso.set({ texto: this.t.errorExportar, error: true });
    } finally {
      this.exportando.set(false);
    }
  }

  // ---- Orden manual (D-42): asa de arrastre y flechas del teclado sobre el asa ----

  /** Mueve una pregunta `delta` lugares (teclado sobre el asa). */
  protected async mover(id: string, delta: number) {
    if (!this.puedeOrdenar()) return;
    const vistas = this.visibles();
    const de = vistas.findIndex((p) => p.id === id);
    const a = Math.min(vistas.length - 1, Math.max(0, de + delta));
    if (de < 0 || de === a) return;
    const anterior = this.lista()!;
    this.ponerOrden(reacomodar(this.preguntas(), moverElemento(vistas, de, a)));
    await this.guardarOrden(anterior, id, 'teclado');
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
    const vistas = this.visibles();
    const de = vistas.findIndex((p) => p.id === a.id);
    if (destino === de || destino < 0) return;
    this.ponerOrden(reacomodar(this.preguntas(), moverElemento(vistas, de, destino)));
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
    clearTimeout(this.temporizadorAviso);
    cancelAnimationFrame(this.autoDesplazar);
  }

  /** Persiste el orden que ya se ve (actualización optimista). Si el servidor lo rechaza vuelve al orden anterior. */
  private async guardarOrden(anterior: ListaPreguntas, id: string, como: 'teclado' | 'asa') {
    this.guardandoOrden.set(true);
    this.aviso.set(null);
    try {
      this.adoptar(await this.api.ordenarPreguntas(this.preguntas().map((p) => p.id)));
      const posicion = this.posiciones().get(id) ?? 0;
      const texto = this.preguntas().find((p) => p.id === id)?.pregunta ?? id;
      this.anuncio.set(this.t.movida(texto, posicion, this.total()));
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
      if (como === 'teclado') this.enfocar(id);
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

  /** La fila cambió de lugar en el DOM: el foco vuelve al asa para seguir moviéndola con el teclado. */
  private enfocar(id: string) {
    const asa = this.host.nativeElement.querySelector<HTMLButtonElement>(`[data-asa="${id}"]`);
    if (asa && !asa.disabled) asa.focus();
  }

  protected alternarCategoria(c: string) {
    this.categoriasFiltro.update((cs) => (cs.includes(c) ? cs.filter((x) => x !== c) : [...cs, c]));
  }

  protected limpiarFiltros() {
    this.busqueda.set('');
    this.categoriasFiltro.set([]);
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

/**
 * Con un filtro solo se ven algunas preguntas: `nuevoOrden` es ese subconjunto ya reordenado y se coloca en los
 * mismos lugares que ocupaba en el banco. Las preguntas que no se ven no cambian de posición.
 */
function reacomodar(todas: readonly PreguntaGuardada[], nuevoOrden: readonly PreguntaGuardada[]): PreguntaGuardada[] {
  const ids = new Set(nuevoOrden.map((p) => p.id));
  const copia = [...todas];
  let i = 0;
  todas.forEach((p, lugar) => {
    if (ids.has(p.id)) copia[lugar] = nuevoOrden[i++];
  });
  return copia;
}

function moverElemento<T>(lista: readonly T[], de: number, a: number): T[] {
  const copia = [...lista];
  const [x] = copia.splice(de, 1);
  copia.splice(a, 0, x);
  return copia;
}
