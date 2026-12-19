import { ChangeDetectionStrategy, Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  API_SESIONES,
  ConexionDeSala,
  DetalleDeSala,
  jugandoEnSuSala,
  ResultadoDeSesion,
  SalaEnLinea,
  SinAccesoError,
} from '../../../core/api-sesiones';
import { entrarComoAdminEnSala } from '../../../core/toma-pendiente';
import { TEXTOS } from '../../../core/textos';
import { Dialogo } from '../../../shared/ui/dialogo';
import { Toast } from '../../../shared/ui/toast';

export const LISTA_CADA_MS = 5000;
export const DETALLE_CADA_MS = 3000;

type Papel = 'arbitro' | 'presentador';

/** Qué confirmación está abierta sobre el detalle de una sala. */
type Confirmacion =
  | { tipo: 'tomar'; rol: Papel }
  | { tipo: 'codigos' }
  | { tipo: 'terminar' }
  | { tipo: 'cerrar' };

/** Nombre con el que se muestra una sala: «Tu sala (Gilberto)» o «Sala de Ana» (Figma 22 · J7). */
export function nombreDeSala(s: { nombre: string; tuya: boolean; dueno: { nombre: string } | null }): string {
  const t = TEXTOS.sesionesActivas;
  if (!s.dueno) return s.nombre;
  return s.tuya ? t.tuSala(s.dueno.nombre) : t.salaDe(s.dueno.nombre);
}

/** «hace 12 min» desde una hora ISO. */
export function haceCuanto(desde: string, ahora = Date.now()): string {
  const t = TEXTOS.sesionesActivas;
  const min = Math.floor((ahora - Date.parse(desde)) / 60_000);
  if (!(min >= 1)) return t.haceUnMomento;
  return min < 60 ? t.haceMin(min) : t.haceHoras(Math.floor(min / 60));
}

/** `/admin/sesiones` (Figma 22 · J7, J7b, J8, J8c, J9): las salas en línea y lo que el admin puede hacer con cada una. */
@Component({
  selector: 'app-sesiones',
  imports: [FormsModule, Dialogo, Toast],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-theme': 'staff' },
  templateUrl: './sesiones.html',
  styleUrl: './sesiones.scss',
})
export class PantallaSesiones implements OnInit, OnDestroy {
  private readonly api = inject(API_SESIONES);
  private readonly router = inject(Router);
  protected readonly t = TEXTOS.sesionesActivas;

  protected readonly estado = signal<'cargando' | 'listo' | 'error'>('cargando');
  protected readonly salas = signal<SalaEnLinea[]>([]);
  protected readonly busqueda = signal('');

  /** La sala cuyo detalle está abierto (J8) y lo último que se supo de ella. */
  protected readonly abierta = signal<string | null>(null);
  protected readonly detalle = signal<DetalleDeSala | null>(null);
  protected readonly confirmacion = signal<Confirmacion | null>(null);
  protected readonly contrasena = signal('');
  protected readonly trabajando = signal(false);
  protected readonly errorDeAccion = signal<string | null>(null);
  protected readonly aviso = signal<{ texto: string; error: boolean } | null>(null);

  protected readonly visibles = computed(() => {
    const q = this.busqueda().trim().toLocaleLowerCase('es');
    if (!q) return this.salas();
    return this.salas().filter((s) =>
      [s.nombre, s.dueno?.nombre, s.dueno?.correo, nombreDeSala(s)].some((x) => x?.toLocaleLowerCase('es').includes(q)),
    );
  });
  protected readonly enJuego = computed(() => this.salas().filter((s) => s.partida !== null).length);
  protected readonly jugandoEnLaPropia = computed(() => jugandoEnSuSala(this.salas(), this.abierta() ?? ''));
  protected readonly nombreAbierta = computed(() => {
    const d = this.detalle();
    return d ? nombreDeSala(d) : '';
  });
  protected readonly dueno = computed(() => this.detalle()?.dueno?.nombre ?? this.detalle()?.nombre ?? '');

  private temporizadorLista: ReturnType<typeof setInterval> | null = null;
  private temporizadorDetalle: ReturnType<typeof setInterval> | null = null;
  private temporizadorAviso: ReturnType<typeof setTimeout> | null = null;
  private destruido = false;

  ngOnInit(): void {
    void this.cargarLista();
    this.temporizadorLista = setInterval(() => void this.cargarLista(), LISTA_CADA_MS);
  }

  ngOnDestroy(): void {
    this.destruido = true;
    if (this.temporizadorLista) clearInterval(this.temporizadorLista);
    this.detenerDetalle();
    if (this.temporizadorAviso) clearTimeout(this.temporizadorAviso);
  }

  protected volver() {
    void this.router.navigateByUrl('/staff');
  }

  protected async cargarLista(): Promise<void> {
    try {
      const salas = await this.api.listar();
      if (this.destruido) return;
      this.salas.set(salas);
      this.estado.set('listo');
    } catch (e) {
      if (this.destruido) return;
      if (e instanceof SinAccesoError) return this.salirPorFaltaDeAcceso();
      // Con una lista ya a la vista, una falla de red no la borra: se reintenta sola en el siguiente turno.
      if (this.estado() !== 'listo') this.estado.set('error');
    }
  }

  protected reintentar() {
    this.estado.set('cargando');
    void this.cargarLista();
  }

  // ---------- Detalle (J8) ----------

  protected async abrir(sala: SalaEnLinea) {
    this.abierta.set(sala.id);
    this.detalle.set(null);
    this.confirmacion.set(null);
    await this.cargarDetalle();
    this.detenerDetalle();
    if (this.abierta() && !this.destruido) this.temporizadorDetalle = setInterval(() => void this.cargarDetalle(), DETALLE_CADA_MS);
  }

  protected cerrarDetalle() {
    this.detenerDetalle();
    this.abierta.set(null);
    this.detalle.set(null);
    this.cerrarConfirmacion();
  }

  private detenerDetalle() {
    if (this.temporizadorDetalle) clearInterval(this.temporizadorDetalle);
    this.temporizadorDetalle = null;
  }

  private async cargarDetalle(): Promise<void> {
    const id = this.abierta();
    if (!id) return;
    try {
      const d = await this.api.detalle(id);
      if (this.destruido || this.abierta() !== id) return;
      if (d === null) {
        // La sala se cerró mientras mirabas: se cierra la ventana y se avisa.
        this.cerrarDetalle();
        this.avisar(this.t.salaCerrada, true);
        void this.cargarLista();
        return;
      }
      this.detalle.set(d);
    } catch (e) {
      if (e instanceof SinAccesoError) this.salirPorFaltaDeAcceso();
    }
  }

  protected conexion(papel: 'arbitro' | 'presentador' | 'pantalla'): ConexionDeSala | null {
    return this.detalle()?.conexiones.find((c) => c.rol === papel) ?? null;
  }

  protected verComoEspectador() {
    const id = this.abierta();
    if (id) void this.router.navigateByUrl(`/admin/sesiones/${encodeURIComponent(id)}/ver`);
  }

  // ---------- Acciones ----------

  protected pedirTomar(rol: Papel) {
    this.errorDeAccion.set(null);
    this.confirmacion.set({ tipo: 'tomar', rol });
  }

  protected pedir(tipo: 'codigos' | 'terminar' | 'cerrar') {
    this.errorDeAccion.set(null);
    this.contrasena.set('');
    this.confirmacion.set({ tipo });
  }

  protected cerrarConfirmacion() {
    if (this.trabajando()) return;
    this.confirmacion.set(null);
    this.contrasena.set('');
    this.errorDeAccion.set(null);
  }

  /** La X de una fila: corta ese celular. Pueden volver a entrar con su código (para sacarlos del todo, CAMBIAR CÓDIGOS). */
  protected async desconectar(rol: Papel) {
    const id = this.abierta();
    if (!id || this.trabajando()) return;
    this.trabajando.set(true);
    const r = await this.api.desconectar(id, rol);
    this.trabajando.set(false);
    if (this.destruido) return;
    if (r === 'ok') {
      this.avisar(this.t.desconectado(rol === 'arbitro' ? 'Árbitro' : 'Presentador'), false);
      await this.cargarDetalle();
    } else {
      this.resolverFalla(r);
    }
  }

  protected async confirmar() {
    const id = this.abierta();
    const c = this.confirmacion();
    if (!id || !c || this.trabajando()) return;
    this.trabajando.set(true);
    this.errorDeAccion.set(null);
    let r: ResultadoDeSesion;
    switch (c.tipo) {
      case 'tomar':
        r = await this.api.tomar(id, c.rol);
        break;
      case 'codigos':
        r = await this.api.cambiarCodigos(id);
        break;
      case 'terminar':
        r = await this.api.terminarPartida(id, this.contrasena());
        break;
      case 'cerrar':
        r = await this.api.cerrarSala(id, this.contrasena());
        break;
    }
    this.trabajando.set(false);
    if (this.destruido) return;
    if (r !== 'ok') {
      if (r === 'contrasena') this.errorDeAccion.set(this.t.contrasenaMala);
      else if (r === 'sinPartida') this.errorDeAccion.set(this.t.sinPartidaEnCurso);
      else if (r === 'sinPermiso' || r === 'noExiste') this.resolverFalla(r);
      else this.errorDeAccion.set(c.tipo === 'tomar' ? this.t.tomarError : this.t.accionError);
      return;
    }
    this.contrasena.set('');
    this.confirmacion.set(null);
    if (c.tipo === 'tomar') {
      // La cookie ya es de esa sala: se abre su pantalla y esa conexión toma el rol sin volver a preguntar.
      entrarComoAdminEnSala(c.rol === 'arbitro' ? 'Staff' : 'Presentador');
      await this.router.navigateByUrl(c.rol === 'arbitro' ? '/staff' : '/presentador');
      return;
    }
    if (c.tipo === 'cerrar') {
      this.cerrarDetalle();
    } else {
      this.avisar(c.tipo === 'codigos' ? this.t.codigosCambiados : this.t.partidaTerminada, false);
      await this.cargarDetalle();
    }

    await this.cargarLista();
  }

  private resolverFalla(r: ResultadoDeSesion) {
    if (r === 'sinPermiso') return this.salirPorFaltaDeAcceso();
    if (r === 'noExiste') {
      this.cerrarDetalle();
      this.avisar(this.t.salaCerrada, true);
      void this.cargarLista();
      return;
    }
    this.avisar(this.t.accionError, true);
  }

  private salirPorFaltaDeAcceso() {
    // La cuenta ya no es admin (o venció su sesión): el servidor decide; aquí solo se sale a la portada.
    void this.router.navigateByUrl('/');
  }

  private avisar(texto: string, error: boolean) {
    this.aviso.set({ texto, error });
    if (this.temporizadorAviso) clearTimeout(this.temporizadorAviso);
    this.temporizadorAviso = setTimeout(() => this.aviso.set(null), error ? 8000 : 4000);
  }

  protected papel(c: Confirmacion | null): string {
    return c?.tipo === 'tomar' && c.rol === 'presentador' ? 'PRESENTADOR' : 'ÁRBITRO';
  }

  protected titular(c: Confirmacion | null): string {
    if (c?.tipo !== 'tomar') return '';
    return this.conexion(c.rol)?.cuenta ?? this.detalle()?.dueno?.nombre ?? this.t.invitado;
  }

  protected hayConectado(c: Confirmacion | null): boolean {
    return c?.tipo === 'tomar' && this.conexion(c.rol) !== null;
  }

  protected tituloDeConfirmacion(c: Confirmacion): string {
    switch (c.tipo) {
      case 'tomar':
        return this.t.tomarTitulo(this.papel(c), this.dueno());
      case 'codigos':
        return this.t.cambiarTitulo;
      case 'terminar':
        return this.t.terminarTitulo(this.dueno());
      case 'cerrar':
        return this.t.cerrarTitulo(this.dueno());
    }
  }

  protected botonDeConfirmacion(c: Confirmacion): string {
    switch (c.tipo) {
      case 'tomar':
        return this.t.tomarBoton;
      case 'codigos':
        return this.t.cambiarBoton;
      case 'terminar':
        return this.t.terminarPartida;
      case 'cerrar':
        return this.t.cerrarSala;
    }
  }

  protected pideContrasena(c: Confirmacion): boolean {
    return c.tipo === 'terminar' || c.tipo === 'cerrar';
  }

  protected puedeConfirmar(c: Confirmacion): boolean {
    return !this.trabajando() && (!this.pideContrasena(c) || this.contrasena().length > 0);
  }

  protected estadoDe(s: SalaEnLinea): string {
    if (!s.partida) return this.t.sinPartida;
    if (s.partida.fase === 'Preparando' && !s.partida.ronda) return this.t.preparando;
    return s.partida.ronda ? `${this.t.enJuego} · ${this.t.ronda(s.partida.ronda.numero, s.partida.ronda.total)}` : this.t.enJuego;
  }

  protected nombreDe(s: SalaEnLinea): string {
    return nombreDeSala(s);
  }

  protected hace(desde: string): string {
    return haceCuanto(desde);
  }
}
