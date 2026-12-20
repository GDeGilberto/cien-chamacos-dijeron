import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnDestroy,
  OnInit,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { API_CUENTAS } from '../../core/api-cuentas';
import { Sesion } from '../../core/api-juego';
import { irAEntrarTrasEliminar } from '../../core/cuenta-eliminada';
import { API_USUARIOS, UsuarioAdmin } from '../../core/api-usuarios';
import { TEXTOS } from '../../core/textos';
import { BotonStaff } from '../../shared/ui/boton-staff';
import { Toast } from '../../shared/ui/toast';
import { ConfirmarEliminar } from './confirmar-eliminar';
import { MiCuenta, ModalCuenta } from './modal-cuenta';

const MS_DE_ESPERA = 300;

/**
 * `/admin/usuarios` y `/admin/cuenta` (Figma 22 · J4, J4b, J5, J5b, J5c, J5d; R-ADM-10 a R-ADM-13): la lista de cuentas con buscador (el
 * servidor busca y pagina, así que sirve con muchísimas cuentas). Tocar una abre el modal de editar; la propia fila y «Mi cuenta» abren el mismo
 * modal en modo `yo`. El superadmin de otra persona sale con candado: nadie lo administra.
 */
@Component({
  selector: 'app-usuarios',
  imports: [RouterLink, BotonStaff, Toast, ModalCuenta, ConfirmarEliminar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-theme': 'staff' },
  template: `
    <a class="volver" routerLink="/staff">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="m15 6-6 6 6 6"
          stroke="currentColor"
          stroke-width="2.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
      {{ t.volver }}
    </a>
    <h1 class="titulo">{{ t.titulo }}</h1>

    @if (aviso(); as a) {
      <app-toast
        [texto]="a.texto"
        [error]="a.error"
        etiquetaCerrar="Cerrar aviso"
        (cerrar)="aviso.set(null)"
      />
    }

    @if (estado() === 'cargando' && !usuarios().length) {
      <p class="estado" role="status">{{ t.cargando }}</p>
    } @else if (estado() === 'error') {
      <p class="estado" role="alert">{{ t.error }}</p>
      <app-boton-staff tipo="secundario" (pulsar)="cargar(true)">{{
        t.reintentar
      }}</app-boton-staff>
    } @else {
      <p class="resumen" data-testid="resumen">
        {{
          busqueda().trim() && totalSinFiltro() !== null
            ? t.resumenFiltrado(total(), totalSinFiltro()!)
            : t.resumen(total())
        }}
      </p>
    }

    <label class="buscar">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="2" />
        <path d="m20 20-3.5-3.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
      </svg>
      <input
        type="search"
        [placeholder]="t.buscar"
        [attr.aria-label]="t.buscar"
        [value]="busqueda()"
        (input)="escribir($any($event.target).value)"
        autocomplete="off"
      />
    </label>

    @if (estado() === 'listo' && !usuarios().length) {
      @if (busqueda().trim()) {
        <section class="vacio" data-testid="sin-resultados">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="2" />
            <path
              d="m20 20-3.5-3.5"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
            />
          </svg>
          <h2>{{ t.sinResultados }}</h2>
          <p>{{ t.sinResultadosDetalle(busqueda().trim()) }}</p>
          <app-boton-staff tipo="secundario" (pulsar)="limpiar()">{{ t.limpiar }}</app-boton-staff>
        </section>
      } @else {
        <p class="estado" data-testid="sin-cuentas">{{ t.sinCuentas }}</p>
      }
    }

    <ul class="lista" [attr.aria-busy]="estado() === 'cargando'">
      @for (u of usuarios(); track u.id) {
        <li>
          <button
            type="button"
            class="fila"
            [class.yo]="u.esYo"
            [disabled]="u.rol === 'superadmin' && !u.esYo"
            (click)="abrir(u)"
          >
            <span class="inicial" aria-hidden="true">{{ inicial(u) }}</span>
            <span class="datos">
              <b
                >{{ u.nombre }}
                @if (u.esYo) {
                  {{ t.tu }}
                }
              </b>
              <small>{{ u.correo }}</small>
            </span>
            @if (u.partidaEnCurso) {
              <span class="chip partida">{{ t.partida }}</span>
            }
            <span
              class="chip"
              [class.oro]="u.rol === 'superadmin'"
              [class.admin]="u.rol === 'admin'"
            >
              @if (u.rol === 'superadmin') {
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <rect
                    x="5"
                    y="11"
                    width="14"
                    height="9"
                    rx="2"
                    stroke="currentColor"
                    stroke-width="2.5"
                  />
                  <path d="M8 11V8a4 4 0 0 1 8 0v3" stroke="currentColor" stroke-width="2.5" />
                </svg>
              }
              {{ t.roles[u.rol] }}
            </span>
            @if (u.rol !== 'superadmin' || u.esYo) {
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="m9 6 6 6-6 6"
                  stroke="currentColor"
                  stroke-width="2.5"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
            }
          </button>
        </li>
      }
    </ul>

    @if (hayMas()) {
      <app-boton-staff
        tipo="secundario"
        [esperando]="estado() === 'cargando'"
        (pulsar)="masCuentas()"
        >{{ t.masCuentas }}</app-boton-staff
      >
    }

    @switch (modal().tipo) {
      @case ('editar') {
        <app-modal-cuenta
          modo="editar"
          [usuario]="usuarioDelModal()"
          (cerrar)="modal.set({ tipo: 'ninguno' })"
          (guardado)="guardado()"
          (eliminar)="pedirEliminar()"
          (sesionVencida)="vencida()"
        />
      }
      @case ('yo') {
        <app-modal-cuenta
          modo="yo"
          [yo]="yo()"
          (cerrar)="cerrarYo()"
          (guardado)="guardado()"
          (eliminar)="modal.set({ tipo: 'eliminarYo' })"
          (sesionVencida)="vencida()"
        />
      }
      @case ('eliminarYo') {
        <app-confirmar-eliminar
          [yo]="yo()"
          (cancelar)="modal.set({ tipo: 'yo' })"
          (eliminada)="cuentaPropiaEliminada()"
          (sesionVencida)="vencida()"
        />
      }
      @case ('eliminar') {
        <app-confirmar-eliminar
          [usuario]="usuarioDelModal()!"
          (cancelar)="modal.set({ tipo: 'editar', usuario: usuarioDelModal()! })"
          (eliminada)="eliminada()"
          (sesionVencida)="vencida()"
        />
      }
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 14px;
      min-height: 100dvh;
      padding: 24px 14px;
      background: var(--bg-base);
      color: var(--text-primary);
    }
    .volver {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 44px;
      font-weight: 700;
      color: var(--text-accent);
      text-decoration: none;
    }
    .titulo {
      margin: 0;
      font: 400 40px/1 var(--fuente-titulo);
      color: var(--color-gold-500);
    }
    .resumen,
    .estado {
      margin: 0;
      font-size: 16px;
      font-weight: 700;
      color: var(--text-accent);
    }
    .buscar {
      display: flex;
      align-items: center;
      gap: 10px;
      min-height: 50px;
      padding: 0 14px;
      border: 2px solid var(--border-default);
      border-radius: 12px;
      background: var(--bg-surface);
      color: var(--text-secondary);
    }
    .buscar input {
      flex: 1;
      min-width: 0;
      border: 0;
      background: none;
      color: var(--text-primary);
      font: 700 18px/1.2 var(--fuente-texto);
    }
    .buscar input:focus-visible {
      outline: 3px solid var(--text-primary);
      outline-offset: 6px;
    }
    .lista {
      display: flex;
      flex-direction: column;
      gap: 10px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .fila {
      display: flex;
      align-items: center;
      gap: 12px;
      width: 100%;
      padding: 12px 14px;
      border: 2px solid var(--border-default);
      border-radius: 16px;
      background: var(--bg-surface);
      color: var(--text-secondary);
      text-align: left;
      cursor: pointer;
    }
    .fila.yo {
      border-color: var(--color-gold-500);
    }
    .fila:disabled {
      cursor: default;
      opacity: 0.85;
    }
    .inicial {
      display: grid;
      flex: none;
      place-items: center;
      width: 44px;
      height: 44px;
      border: 2px solid var(--border-default);
      border-radius: 22px;
      background: var(--bg-base);
      font: 400 22px/1 var(--fuente-titulo);
      color: var(--color-gold-500);
    }
    .datos {
      display: flex;
      flex: 1;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .datos b {
      overflow: hidden;
      font: 400 22px/1.1 var(--fuente-titulo);
      color: #fff;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .datos small {
      overflow: hidden;
      font-size: 14px;
      font-weight: 700;
      color: var(--text-accent);
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .chip {
      display: inline-flex;
      flex: none;
      align-items: center;
      gap: 6px;
      padding: 5px 10px;
      border: 1.5px solid var(--border-default);
      border-radius: 16px;
      font-size: 12px;
      font-weight: 800;
      color: var(--text-secondary);
    }
    .chip.admin {
      color: var(--text-accent);
    }
    .chip.oro {
      border-color: var(--color-gold-500);
      background: var(--color-gold-500);
      color: var(--color-indigo-900);
    }
    .chip.partida {
      border-color: var(--color-gold-500);
      color: var(--color-gold-500);
    }
    .vacio {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      padding-top: 24px;
      color: var(--text-secondary);
      text-align: center;
    }
    .vacio h2 {
      margin: 0;
      font: 400 28px/1 var(--fuente-titulo);
      color: var(--text-accent);
    }
    .vacio p {
      margin: 0 0 8px;
      font-weight: 700;
      color: var(--text-accent);
    }
    .vacio app-boton-staff {
      width: 100%;
    }
  `,
})
export class PantallaUsuarios implements OnInit, OnDestroy {
  private readonly api = inject(API_USUARIOS);
  private readonly cuentas = inject(API_CUENTAS);
  private readonly router = inject(Router);
  private readonly sesion = inject(Sesion);
  private readonly ruta = inject(ActivatedRoute);

  protected readonly t = TEXTOS.admin.lista;
  protected readonly estado = signal<'cargando' | 'listo' | 'error'>('cargando');
  protected readonly usuarios = signal<UsuarioAdmin[]>([]);
  protected readonly total = signal(0);
  /** Cuántas cuentas hay sin filtrar (la última vez que se leyó sin búsqueda): «0 de 5 cuentas». */
  protected readonly totalSinFiltro = signal<number | null>(null);
  protected readonly busqueda = signal('');
  protected readonly pagina = signal(1);
  protected readonly aviso = signal<{ texto: string; error: boolean } | null>(null);
  protected readonly yo = signal<MiCuenta | null>(null);
  protected readonly modal = signal<
    | { tipo: 'ninguno' }
    | { tipo: 'yo' }
    | { tipo: 'eliminarYo' }
    | { tipo: 'editar'; usuario: UsuarioAdmin }
    | { tipo: 'eliminar'; usuario: UsuarioAdmin }
  >({ tipo: 'ninguno' });
  protected readonly usuarioDelModal = computed(() => {
    const m = this.modal();
    return m.tipo === 'editar' || m.tipo === 'eliminar' ? m.usuario : null;
  });
  protected readonly hayMas = computed(() => this.usuarios().length < this.total());

  private temporizador: ReturnType<typeof setTimeout> | null = null;
  /** Cada lectura lleva su número: si llega tarde una respuesta vieja (se siguió escribiendo), se ignora. */
  private lectura = 0;
  private abrirYoAlCargar = false;

  ngOnInit(): void {
    this.abrirYoAlCargar = this.ruta.snapshot.data['miCuenta'] === true;
    void this.cargar(true);
    if (this.abrirYoAlCargar) void this.abrirMiCuenta();
  }

  ngOnDestroy(): void {
    if (this.temporizador) clearTimeout(this.temporizador);
  }

  protected inicial(u: UsuarioAdmin): string {
    return (u.nombre.trim()[0] ?? u.correo[0] ?? '?').toUpperCase();
  }

  protected escribir(texto: string): void {
    this.busqueda.set(texto);
    if (this.temporizador) clearTimeout(this.temporizador);
    this.temporizador = setTimeout(() => void this.cargar(true), MS_DE_ESPERA);
  }

  protected limpiar(): void {
    this.busqueda.set('');
    void this.cargar(true);
  }

  protected masCuentas(): void {
    this.pagina.update((p) => p + 1);
    void this.cargar(false);
  }

  /** Lee la lista (desde la primera página, o agregando la siguiente). */
  protected async cargar(desdeElPrincipio: boolean): Promise<void> {
    if (desdeElPrincipio) this.pagina.set(1);
    const mia = ++this.lectura;
    this.estado.set('cargando');
    const buscar = this.busqueda();
    const r = await this.api.listar(buscar, this.pagina());
    if (mia !== this.lectura) return;
    if (r === 'sinPermiso') return this.vencida();
    if (r === null) return this.estado.set('error');
    this.usuarios.set(desdeElPrincipio ? r.usuarios : [...this.usuarios(), ...r.usuarios]);
    this.total.set(r.total);
    if (!buscar.trim()) this.totalSinFiltro.set(r.total);
    this.estado.set('listo');
  }

  protected abrir(u: UsuarioAdmin): void {
    if (u.esYo) return void this.abrirMiCuenta();
    if (u.rol === 'superadmin') return;
    this.modal.set({ tipo: 'editar', usuario: u });
  }

  protected async abrirMiCuenta(): Promise<void> {
    const datos = await this.cuentas.yo();
    if (!datos) return this.vencida();
    this.yo.set(datos);
    this.modal.set({ tipo: 'yo' });
  }

  protected cerrarYo(): void {
    this.modal.set({ tipo: 'ninguno' });
    // «Mi cuenta» del menú vive en su propia ruta: al cerrar se queda la lista, igual que desde la fila propia.
    if (this.abrirYoAlCargar) this.abrirYoAlCargar = false;
  }

  protected pedirEliminar(): void {
    const u = this.usuarioDelModal();
    if (u) this.modal.set({ tipo: 'eliminar', usuario: u });
  }

  protected guardado(): void {
    this.modal.set({ tipo: 'ninguno' });
    this.aviso.set({ texto: this.t.guardada, error: false });
    void this.cargar(true);
  }

  protected eliminada(): void {
    this.modal.set({ tipo: 'ninguno' });
    this.aviso.set({ texto: this.t.eliminada, error: false });
    void this.cargar(true);
  }

  /** R-ADM-28: el admin eliminó su propia cuenta; ya no hay a qué volver en esta lista. */
  protected cuentaPropiaEliminada(): void {
    this.modal.set({ tipo: 'ninguno' });
    void irAEntrarTrasEliminar(this.router, this.sesion);
  }

  protected vencida(): void {
    this.modal.set({ tipo: 'ninguno' });
    void this.router.navigateByUrl('/');
  }
}
