import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { API_JUEGO, Sesion } from '../../core/api-juego';
import { CambioPregunta, coincide, ListaPreguntas, PreguntaGuardada, ResultadoImportacion } from '../../core/preguntas';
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
export class PantallaPreguntas implements OnInit {
  private readonly api = inject(API_JUEGO);
  private readonly sesion = inject(Sesion);
  private readonly router = inject(Router);
  protected readonly t = TEXTOS.preguntas;

  protected readonly estado = signal<'cargando' | 'listo' | 'error'>('cargando');
  protected readonly lista = signal<ListaPreguntas | null>(null);
  protected readonly busqueda = signal('');
  protected readonly categoriaFiltro = signal('');
  protected readonly vista = signal<Vista>({ tipo: 'lista' });
  /** Resultado de la última acción (guardar, eliminar, importar, exportar). */
  protected readonly aviso = signal<{ texto: string; error: boolean } | null>(null);
  protected readonly exportando = signal(false);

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
