import { ChangeDetectionStrategy, Component, computed, inject, input, OnInit, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { API_JUEGO } from '../../core/api-juego';
import {
  aEditada,
  Borrador,
  borradorDe,
  borradorVacio,
  CambioPregunta,
  ErrorApi,
  filaVacia,
  MAX_CATEGORIA,
  MAX_PREGUNTA,
  MAX_RESPUESTA,
  MAX_RESPUESTAS,
  MIN_RESPUESTAS,
  ordenarFilas,
  PreguntaGuardada,
  validarBorrador,
} from '../../core/preguntas';
import { TEXTOS } from '../../core/textos';
import { BotonMantener } from '../../shared/ui/boton-mantener';
import { BotonStaff } from '../../shared/ui/boton-staff';

/** Editor de una pregunta (nueva o existente): categoría, texto y de 3 a 8 respuestas con puntos, con validación en vivo. */
@Component({
  selector: 'app-editor-pregunta',
  imports: [FormsModule, BotonStaff, BotonMantener],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './editor-pregunta.html',
  styleUrl: './editor-pregunta.scss',
})
export class EditorPregunta implements OnInit {
  private readonly api = inject(API_JUEGO);
  protected readonly t = TEXTOS.preguntas;

  /** La pregunta que se edita; null = nueva. */
  readonly pregunta = input<PreguntaGuardada | null>(null);
  /** Categorías que ya existen, para sugerirlas. */
  readonly categorias = input<string[]>([]);
  readonly guardada = output<CambioPregunta>();
  readonly eliminada = output<CambioPregunta>();
  readonly cancelar = output<void>();
  readonly sesionVencida = output<void>();

  protected readonly maxCategoria = MAX_CATEGORIA;
  protected readonly maxPregunta = MAX_PREGUNTA;
  protected readonly maxRespuesta = MAX_RESPUESTA;
  protected readonly minFilas = MIN_RESPUESTAS;
  protected readonly maxFilas = MAX_RESPUESTAS;

  protected readonly borrador = signal<Borrador>(borradorVacio());
  protected readonly errores = computed(() => validarBorrador(this.borrador()));
  /** Después del primer intento de guardar se muestran también los campos vacíos. */
  protected readonly intentado = signal(false);
  protected readonly guardando = signal(false);
  protected readonly eliminando = signal(false);
  protected readonly confirmando = signal(false);
  protected readonly error = signal<string | null>(null);

  ngOnInit(): void {
    const p = this.pregunta();
    this.borrador.set(p ? borradorDe(p) : borradorVacio());
  }

  protected setCategoria(v: string) {
    this.borrador.update((b) => ({ ...b, categoria: v }));
  }

  protected setPregunta(v: string) {
    this.borrador.update((b) => ({ ...b, pregunta: v }));
  }

  protected setFila(i: number, campo: 'texto' | 'puntos', v: string) {
    this.borrador.update((b) => ({ ...b, filas: b.filas.map((f, j) => (j === i ? { ...f, [campo]: v } : f)) }));
  }

  protected agregarFila() {
    this.borrador.update((b) => (b.filas.length >= MAX_RESPUESTAS ? b : { ...b, filas: [...b.filas, filaVacia()] }));
  }

  protected quitarFila(i: number) {
    this.borrador.update((b) => (b.filas.length <= MIN_RESPUESTAS ? b : { ...b, filas: b.filas.filter((_, j) => j !== i) }));
  }

  protected ordenar() {
    this.borrador.update((b) => ({ ...b, filas: ordenarFilas(b.filas) }));
  }

  /** Los errores de categoría y pregunta se muestran si ya se intentó guardar o si lo escrito ya es inválido. */
  protected errorCampo(campo: 'categoria' | 'pregunta'): string | null {
    const e = this.errores()[campo];
    return e && (this.intentado() || this.borrador()[campo].trim()) ? e : null;
  }

  protected generales(): string[] {
    const hayAlgo = this.borrador().filas.some((f) => f.texto.trim() || f.puntos.trim());
    return this.intentado() || hayAlgo ? this.errores().general : [];
  }

  protected async guardar() {
    this.intentado.set(true);
    this.error.set(null);
    if (!this.errores().valido || this.guardando()) return;
    this.guardando.set(true);
    try {
      this.guardada.emit(await this.api.guardarPregunta(this.pregunta()?.id ?? null, aEditada(this.borrador())));
    } catch (e) {
      this.alFallar(e, this.t.errorGuardar);
    } finally {
      this.guardando.set(false);
    }
  }

  protected async eliminar() {
    const p = this.pregunta();
    if (!p || this.eliminando()) return;
    this.eliminando.set(true);
    this.error.set(null);
    try {
      this.eliminada.emit(await this.api.eliminarPregunta(p.id));
    } catch (e) {
      this.confirmando.set(false);
      this.alFallar(e, this.t.errorEliminar);
    } finally {
      this.eliminando.set(false);
    }
  }

  private alFallar(e: unknown, generico: string) {
    if (e instanceof ErrorApi && (e.estado === 401 || e.estado === 403)) return this.sesionVencida.emit();
    this.error.set(e instanceof ErrorApi && e.message ? `${generico} ${e.message}.` : generico);
  }
}
