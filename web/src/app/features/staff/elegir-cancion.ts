import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { PistaMusica } from '../../core/contratos';
import { duracionTexto, tamanoTexto, tematicasDe, urlDeArchivo } from '../../core/musica';
import { TEXTOS } from '../../core/textos';
import { VistaPrevia } from '../../core/vista-previa';
import { Dialogo } from '../../shared/ui/dialogo';

export type EstadoDescarga = { tipo: 'bajando' } | { tipo: 'error'; mensaje: string };

/**
 * ELEGIR CANCIÓN: hoja a pantalla completa con filtros por temática y una tarjeta por canción.
 * La vista previa (`VistaPrevia`, de la pantalla que la abre) apunta a la fuente original: no hace falta descargar para oírla.
 */
@Component({
  selector: 'app-elegir-cancion',
  imports: [Dialogo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './elegir-cancion.html',
  styleUrl: './elegir-cancion.scss',
})
export class ElegirCancion {
  protected readonly t = TEXTOS.musica;
  protected readonly previa = inject(VistaPrevia);

  readonly pistas = input.required<PistaMusica[]>();
  readonly elegida = input.required<string>();
  readonly cargando = input(false);
  readonly descargas = input<Record<string, EstadoDescarga>>({});
  readonly elegir = output<string>();
  readonly descargar = output<string>();
  readonly cerrar = output<void>();

  protected readonly filtro = signal<string | null>(null);
  protected readonly tematicas = computed(() => tematicasDe(this.pistas()));
  protected readonly visibles = computed(() => this.pistas().filter((p) => this.filtro() === null || p.tematica === this.filtro()));

  /** Lo que lee el lector de pantalla cuando una canción cambia de estado (aria-live). */
  protected readonly anuncio = computed(() => {
    const d = this.descargas();
    const id = Object.keys(d)[0];
    const p = this.pistas().find((x) => x.id === id);
    if (!p) return '';
    const e = d[id];
    return e.tipo === 'bajando' ? `${this.t.descargando} ${p.titulo}` : `${p.titulo}: ${this.t.errorDescarga(e.mensaje)}`;
  });

  protected readonly duracion = (p: PistaMusica) => duracionTexto(p.duracionSegundos);
  protected readonly tamano = (p: PistaMusica) => tamanoTexto(p.bytes);
  protected readonly estado = (p: PistaMusica): EstadoDescarga | null => this.descargas()[p.id] ?? null;

  protected escuchar(p: PistaMusica) {
    this.previa.alternar(p.id, p.url || urlDeArchivo(p.id));
  }
}
