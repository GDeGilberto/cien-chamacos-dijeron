import { ChangeDetectionStrategy, Component, computed, inject, model, OnInit, signal } from '@angular/core';
import { PistaMusica } from '../../core/contratos';
import { API_MUSICA, duracionTexto, MUSICA_POR_DEFECTO, ordenarPistas, urlDeArchivo } from '../../core/musica';
import { TEXTOS } from '../../core/textos';
import { VistaPrevia } from '../../core/vista-previa';
import { ElegirCancion, EstadoDescarga } from './elegir-cancion';

/**
 * "Canción de la partida" (D-49): la tarjeta de la elegida y, con «Cambiar», la pantalla para escuchar, descargar y elegir.
 * Solo se puede elegir una canción que ya esté en el servidor. `musica` es el id; el de por defecto no se manda al crear.
 */
@Component({
  selector: 'app-selector-musica',
  imports: [ElegirCancion],
  providers: [VistaPrevia],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="seccion" aria-labelledby="musica-rotulo">
      <h2 id="musica-rotulo" class="c-rotulo">{{ t.seccion }}</h2>
      <div class="tarjeta">
        <div class="datos">
          <p class="titulo c-cuerpo-grande">{{ elegida()?.titulo ?? 'Deck the Halls' }}</p>
          @if (elegida(); as p) {
            <p class="meta c-nota">{{ p.autor }} · {{ p.tematica }} · {{ duracion(p) }}</p>
          }
          <p class="etiqueta c-rotulo">{{ elegida()?.porDefecto === false ? t.enServidor : t.incluida }}</p>
        </div>
        <div class="acciones">
          <button type="button" class="boton" [attr.aria-pressed]="previa.sonando() === musica()" (click)="escuchar()">
            {{ previa.sonando() === musica() ? '■ ' + t.detener : '▶ ' + t.escuchar }}
          </button>
          <button type="button" class="boton principal" aria-haspopup="dialog" (click)="abrir()">{{ t.cambiar }}</button>
        </div>
        @if (previa.fallo() === musica()) {
          <p class="error c-nota" role="alert">{{ t.errorVistaPrevia }}</p>
        }
      </div>
      @if (errorCatalogo()) {
        <p class="error c-nota" role="alert">
          {{ t.errorCatalogo }}
          <button type="button" class="enlace-boton" (click)="cargar()">{{ t.reintentar }}</button>
        </p>
      }
    </section>

    @if (abierta()) {
      <app-elegir-cancion
        [pistas]="pistas()"
        [elegida]="musica()"
        [cargando]="cargando()"
        [descargas]="descargas()"
        (elegir)="elegir($event)"
        (descargar)="descargar($event)"
        (cerrar)="cerrar()"
      />
    }
  `,
  styleUrl: './selector-musica.scss',
})
export class SelectorMusica implements OnInit {
  private readonly api = inject(API_MUSICA);
  protected readonly previa = inject(VistaPrevia);
  protected readonly t = TEXTOS.musica;

  readonly musica = model<string>(MUSICA_POR_DEFECTO);

  protected readonly pistas = signal<PistaMusica[]>([]);
  protected readonly cargando = signal(true);
  protected readonly errorCatalogo = signal(false);
  protected readonly abierta = signal(false);
  protected readonly descargas = signal<Record<string, EstadoDescarga>>({});
  protected readonly elegida = computed(() => this.pistas().find((p) => p.id === this.musica()) ?? null);
  protected readonly duracion = (p: PistaMusica) => duracionTexto(p.duracionSegundos);

  ngOnInit() {
    void this.cargar();
  }

  protected async cargar() {
    this.cargando.set(true);
    this.errorCatalogo.set(false);
    try {
      this.pistas.set(ordenarPistas(await this.api.listar()));
    } catch {
      this.errorCatalogo.set(true);
    } finally {
      this.cargando.set(false);
    }
  }

  protected escuchar() {
    this.previa.alternar(this.musica(), urlDeArchivo(this.musica()));
  }

  protected abrir() {
    this.previa.detener();
    this.abierta.set(true);
    if (this.errorCatalogo() || !this.pistas().length) void this.cargar();
  }

  protected cerrar() {
    this.previa.detener();
    this.abierta.set(false);
  }

  protected elegir(id: string) {
    this.musica.set(id);
    this.cerrar();
  }

  /** El POST no da progreso: mientras responde, la canción queda "descargando". Un 409 (ya se baja) se muestra igual. */
  protected async descargar(id: string) {
    if (this.descargas()[id]?.tipo === 'bajando') return;
    this.fijar(id, { tipo: 'bajando' });
    try {
      const nueva = await this.api.descargar(id);
      this.pistas.update((l) => l.map((p) => (p.id === id ? nueva : p)));
      this.quitar(id);
    } catch (e) {
      this.fijar(id, { tipo: 'error', mensaje: e instanceof Error && e.message ? e.message : 'Error del servidor' });
    }
  }

  private fijar(id: string, estado: EstadoDescarga) {
    this.descargas.update((d) => ({ ...d, [id]: estado }));
  }

  private quitar(id: string) {
    this.descargas.update((d) => Object.fromEntries(Object.entries(d).filter(([k]) => k !== id)));
  }
}
