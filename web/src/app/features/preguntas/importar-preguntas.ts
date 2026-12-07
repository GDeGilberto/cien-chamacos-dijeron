import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { API_JUEGO } from '../../core/api-juego';
import { ErrorApi, MAX_BYTES_IMPORTAR, ModoImportacion, ResultadoImportacion } from '../../core/preguntas';
import { TEXTOS } from '../../core/textos';
import { BotonStaff } from '../../shared/ui/boton-staff';

const MAX_ERRORES_VISIBLES = 50;

/** Importar un CSV: se elige el archivo, se ve el resultado (vista previa, sin cambiar nada) y recién entonces se confirma. */
@Component({
  selector: 'app-importar-preguntas',
  imports: [FormsModule, BotonStaff],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './importar-preguntas.html',
  styleUrl: './importar-preguntas.scss',
})
export class ImportarPreguntas {
  private readonly api = inject(API_JUEGO);
  protected readonly t = TEXTOS.preguntas;

  readonly importada = output<ResultadoImportacion>();
  readonly cancelar = output<void>();
  readonly sesionVencida = output<void>();

  protected readonly modo = signal<ModoImportacion>('combinar');
  protected readonly nombreArchivo = signal('');
  protected readonly previa = signal<ResultadoImportacion | null>(null);
  protected readonly trabajando = signal(false);
  protected readonly confirmando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly erroresVisibles = computed(() => (this.previa()?.errores ?? []).slice(0, MAX_ERRORES_VISIBLES));
  protected readonly erroresOcultos = computed(() => Math.max(0, (this.previa()?.errores.length ?? 0) - MAX_ERRORES_VISIBLES));
  protected readonly puedeConfirmar = computed(() => {
    const p = this.previa();
    return !!p && p.validas > 0 && !p.motivo;
  });

  private csv = '';

  protected async elegir(e: Event) {
    const archivo = (e.target as HTMLInputElement).files?.[0];
    this.previa.set(null);
    this.error.set(null);
    this.csv = '';
    if (!archivo) return this.nombreArchivo.set('');
    this.nombreArchivo.set(archivo.name);
    if (archivo.size > MAX_BYTES_IMPORTAR) return this.error.set(this.t.archivoGrande);
    this.csv = await archivo.text();
    await this.verPrevia();
  }

  protected async cambiarModo(m: ModoImportacion) {
    this.modo.set(m);
    if (this.csv) await this.verPrevia();
  }

  protected async confirmar() {
    if (!this.puedeConfirmar() || this.confirmando()) return;
    this.confirmando.set(true);
    this.error.set(null);
    try {
      const r = await this.api.importarPreguntas(this.csv, this.modo(), true);
      if (r.aplicado) this.importada.emit(r);
      else this.previa.set(r);
    } catch (e) {
      this.alFallar(e);
    } finally {
      this.confirmando.set(false);
    }
  }

  private async verPrevia() {
    this.trabajando.set(true);
    try {
      this.previa.set(await this.api.importarPreguntas(this.csv, this.modo(), false));
    } catch (e) {
      this.previa.set(null);
      this.alFallar(e);
    } finally {
      this.trabajando.set(false);
    }
  }

  private alFallar(e: unknown) {
    if (e instanceof ErrorApi && (e.estado === 401 || e.estado === 403)) return this.sesionVencida.emit();
    this.error.set(e instanceof ErrorApi && e.estado === 413 ? this.t.archivoGrande : this.t.errorImportar);
  }
}
