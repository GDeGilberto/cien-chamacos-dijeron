import { ChangeDetectionStrategy, Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { API_SESIONES, DetalleDeSala, jugandoEnSuSala, SinAccesoError } from '../../../core/api-sesiones';
import { RolPantalla, SobreVista, VistaComun, VistaPresentador, VistaStaff, VistaTablero } from '../../../core/contratos';
import { ErrorDelServidor, EstadoTransporte } from '../../../core/fuente-de-vistas';
import { FUENTE_ESPECTADOR, RespuestaDeEspiar } from '../../../core/fuente-espectador';
import { TEXTOS } from '../../../core/textos';
import { entrarComoAdminEnSala } from '../../../core/toma-pendiente';
import { Dialogo } from '../../../shared/ui/dialogo';
import { DETALLE_CADA_MS, nombreDeSala } from './sesiones';

/** Cuánto se espera a que vuelva el árbitro antes de ofrecer su lugar (Figma 22 · J8e). */
export const ESPERA_DEL_TITULAR_S = 15;

type Pestana = 'tablero' | 'arbitro' | 'presentador';

/**
 * `/admin/sesiones/:salaId/ver` (Figma 22 · J8b, J8d, J8e): el admin mira una sala sin ser parte de ella. Solo lectura: la conexión no
 * puede unirse ni mandar comandos (R-ADM-25). Muestra una versión simplificada de las tres pantallas (tablero, árbitro, presentador) con
 * lo que cada una ve; las pantallas de verdad están hechas para mandar comandos con un solo rol y aquí no hay nada que tocar.
 */
@Component({
  selector: 'app-espectador',
  imports: [Dialogo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-theme': 'staff' },
  templateUrl: './espectador.html',
  styleUrl: './espectador.scss',
})
export class PantallaEspectador implements OnInit, OnDestroy {
  private readonly fuente = inject(FUENTE_ESPECTADOR);
  private readonly api = inject(API_SESIONES);
  private readonly router = inject(Router);
  private readonly salaId = inject(ActivatedRoute).snapshot.paramMap.get('salaId') ?? '';
  protected readonly t = TEXTOS.sesionesActivas;

  protected readonly pestana = signal<Pestana>('tablero');
  protected readonly transporte = signal<EstadoTransporte>('desconectado');
  protected readonly estado = signal<'conectando' | 'mirando' | 'sinAcceso' | 'error' | 'cerrada'>('conectando');
  protected readonly partidaId = signal<string | null>(null);
  protected readonly detalle = signal<DetalleDeSala | null>(null);
  protected readonly ahora = signal(Date.now());
  /** Desde cuándo se vio la sala sin árbitro (J8e); null mientras hay uno. */
  protected readonly sinArbitroDesde = signal<number | null>(null);

  private readonly vistas = signal<{ Tablero?: SobreVista<'Tablero'>; Staff?: SobreVista<'Staff'>; Presentador?: SobreVista<'Presentador'> }>({});
  private readonly ultimos = new Map<RolPantalla, { epoca: string; seq: number }>();

  protected readonly tablero = computed<VistaTablero | null>(() => this.vistas().Tablero?.payload ?? null);
  protected readonly staff = computed<VistaStaff | null>(() => this.vistas().Staff?.payload ?? null);
  protected readonly presentador = computed<VistaPresentador | null>(() => this.vistas().Presentador?.payload ?? null);
  protected readonly comun = computed<VistaComun | null>(() => this.tablero()?.comun ?? this.staff()?.comun ?? this.presentador()?.comun ?? null);

  protected readonly terminada = computed(() => {
    const f = this.comun()?.fase;
    return f === 'Terminada' || f === 'Abandonada';
  });
  protected readonly ganador = computed(() => {
    const c = this.comun();
    if (!c || c.fase !== 'Terminada') return null;
    return c.ganador === 'A' ? c.a.nombre : c.ganador === 'B' ? c.b.nombre : null;
  });
  protected readonly nombreSala = computed(() => {
    const d = this.detalle();
    return d ? nombreDeSala(d) : '';
  });
  protected readonly dueno = computed(() => this.detalle()?.dueno?.nombre ?? this.detalle()?.nombre ?? '');
  protected readonly arbitroConectado = computed(() => this.detalle()?.conexiones.find((c) => c.rol === 'arbitro') ?? null);
  protected readonly presentadorConectado = computed(() => this.detalle()?.conexiones.find((c) => c.rol === 'presentador') ?? null);
  protected readonly nombreArbitro = computed(() => this.arbitroConectado()?.cuenta ?? (this.arbitroConectado() ? this.t.invitado : this.t.sinNadie));
  protected readonly nombrePresentador = computed(() => this.presentadorConectado()?.cuenta ?? (this.presentadorConectado() ? this.t.invitado : this.t.sinNadie));
  /** Quién se desconectó, para el título de la cinta roja: la cuenta que estaba, o quien organiza. */
  private ultimoArbitro = '';
  protected readonly quienSeFue = computed(() => this.ultimoArbitro || this.dueno() || this.t.invitado);

  /** J8e: hay partida en curso, no hay árbitro conectado y se está esperando a que vuelva. */
  protected readonly sinArbitro = computed(() => this.sinArbitroDesde() !== null && !this.terminada() && this.partidaId() !== null);
  protected readonly segundosParaTomar = computed(() => {
    const desde = this.sinArbitroDesde();
    return desde === null ? 0 : Math.max(0, ESPERA_DEL_TITULAR_S - Math.floor((this.ahora() - desde) / 1000));
  });
  protected readonly puedeTomarSuLugar = computed(() => this.sinArbitro() && this.segundosParaTomar() === 0);
  protected readonly puedeTomar = computed(() => this.estado() === 'mirando' && !this.terminada() && this.partidaId() !== null && !this.sinArbitro());

  /** Cinta fija de arriba: `mirando` (dorada), `termino` (verde) o `desconectado` (roja). */
  protected readonly cinta = computed<'mirando' | 'termino' | 'desconectado'>(() => (this.terminada() ? 'termino' : this.sinArbitro() ? 'desconectado' : 'mirando'));

  // Confirmación de tomar el control (J8c).
  protected readonly confirmando = signal(false);
  protected readonly tomando = signal(false);
  protected readonly errorDeToma = signal<string | null>(null);
  protected readonly jugandoEnLaPropia = signal(false);

  private temporizadorDetalle: ReturnType<typeof setInterval> | null = null;
  private temporizadorReloj: ReturnType<typeof setInterval> | null = null;
  private destruido = false;
  private espiando: Promise<void> | null = null;

  async ngOnInit(): Promise<void> {
    this.temporizadorReloj = setInterval(() => this.ahora.set(Date.now()), 1000);
    await this.fuente.conectar({
      vista: (s) => this.recibir(s),
      estado: (e) => this.cambioDeTransporte(e),
    });
    await this.refrescarDetalle();
    this.temporizadorDetalle = setInterval(() => void this.refrescarDetalle(), DETALLE_CADA_MS);
  }

  ngOnDestroy(): void {
    this.destruido = true;
    if (this.temporizadorDetalle) clearInterval(this.temporizadorDetalle);
    if (this.temporizadorReloj) clearInterval(this.temporizadorReloj);
    void this.fuente.desconectar();
  }

  protected volver() {
    void this.router.navigateByUrl('/admin/sesiones');
  }

  protected elegir(p: Pestana) {
    this.pestana.set(p);
  }

  // ---------- Conexión ----------

  private cambioDeTransporte(e: EstadoTransporte) {
    const antes = this.transporte();
    this.transporte.set(e);
    // Al reconectar el servidor ya no nos tiene en los grupos: se vuelve a pedir.
    if (e === 'conectado') void this.espiar();
    else if (antes === 'desconectado' && e === 'conectando') this.estado.set('conectando');
  }

  /** Une la conexión a la partida en curso de la sala. Se repite al reconectar y cuando la sala empieza otra partida. */
  protected espiar(): Promise<void> {
    this.espiando ??= this.hacerEspiar().finally(() => (this.espiando = null));
    return this.espiando;
  }

  private async hacerEspiar(): Promise<void> {
    try {
      const r = await this.fuente.espiar(this.salaId);
      if (this.destruido) return;
      this.estado.set('mirando');
      this.aceptar(r);
    } catch (e) {
      if (this.destruido) return;
      if (e instanceof ErrorDelServidor && e.codigo === 'NoPermitido') {
        this.estado.set('sinAcceso');
        void this.router.navigateByUrl('/');
      } else if (e instanceof ErrorDelServidor && e.codigo === 'NoEncontrada') {
        this.estado.set('cerrada');
      } else {
        this.estado.set('error');
      }
    }
  }

  private aceptar(r: RespuestaDeEspiar) {
    if (r.partidaId !== this.partidaId()) {
      this.partidaId.set(r.partidaId);
      this.vistas.set({});
      this.ultimos.clear();
    }
    if (r.partidaId === null) return;
    for (const sobre of [r.tablero, r.staff, r.presentador]) if (sobre) this.recibir(sobre, true);
  }

  /** Acepta una vista de la partida que se está mirando si es más nueva que la última de ese rol (o de otra época del servidor). */
  protected recibir(sobre: SobreVista, completa = false): void {
    if (sobre.payload.comun.partidaId !== this.partidaId()) return;
    const ultimo = this.ultimos.get(sobre.tipo);
    if (ultimo && ultimo.epoca === sobre.epoca && (completa ? sobre.seq < ultimo.seq : sobre.seq <= ultimo.seq)) return;
    this.ultimos.set(sobre.tipo, { epoca: sobre.epoca, seq: sobre.seq });
    this.vistas.update((v) => ({ ...v, [sobre.tipo]: sobre }));
  }

  // ---------- Quién está conectado ----------

  protected async refrescarDetalle(): Promise<void> {
    try {
      const d = await this.api.detalle(this.salaId);
      if (this.destruido) return;
      if (d === null) {
        this.estado.set('cerrada');
        return;
      }
      this.detalle.set(d);
      const arbitro = d.conexiones.find((c) => c.rol === 'arbitro');
      if (arbitro) {
        this.ultimoArbitro = arbitro.cuenta ?? '';
        this.sinArbitroDesde.set(null);
      } else if (this.sinArbitroDesde() === null) {
        this.sinArbitroDesde.set(Date.now());
        this.ahora.set(Date.now());
      }
      // La sala empezó otra partida (o la primera): se pasa a mirarla.
      if (d.partidaActiva && d.partidaActiva !== this.partidaId() && this.estado() === 'mirando') void this.espiar();
    } catch (e) {
      if (e instanceof SinAccesoError) void this.router.navigateByUrl('/');
    }
  }

  // ---------- Tomar el control (J8c) ----------

  protected async pedirTomar() {
    this.errorDeToma.set(null);
    this.confirmando.set(true);
    try {
      this.jugandoEnLaPropia.set(jugandoEnSuSala(await this.api.listar(), this.salaId));
    } catch {
      this.jugandoEnLaPropia.set(false);
    }
  }

  protected cancelarToma() {
    if (!this.tomando()) this.confirmando.set(false);
  }

  protected async tomar() {
    if (this.tomando()) return;
    this.tomando.set(true);
    this.errorDeToma.set(null);
    const r = await this.api.tomar(this.salaId, 'arbitro');
    this.tomando.set(false);
    if (this.destruido) return;
    if (r === 'ok') {
      entrarComoAdminEnSala('Staff');
      await this.router.navigateByUrl('/staff');
    } else if (r === 'sinPermiso') {
      await this.router.navigateByUrl('/');
    } else if (r === 'noExiste') {
      this.confirmando.set(false);
      this.estado.set('cerrada');
    } else {
      this.errorDeToma.set(this.t.tomarError);
    }
  }

  // ---------- Presentación ----------

  protected fase(c: VistaComun): string {
    return this.t.fases[c.fase];
  }

  protected encabezadoTablero(c: VistaComun): string {
    const r = c.ronda;
    if (!r || r.numero === 0) return this.t.ronda0;
    return this.t.rondaX(r.numero, r.multiplicador);
  }

  protected enControl(c: VistaComun): string {
    const e = c.a.enControl ? c.a : c.b.enControl ? c.b : null;
    return e ? (e.jugadorEnTurno ? `${e.nombre} · ${e.jugadorEnTurno}` : e.nombre) : '—';
  }
}
