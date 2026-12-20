import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnDestroy,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { API_USUARIOS, ResultadoAdmin, RolAsignable, UsuarioAdmin } from '../../core/api-usuarios';
import { contrasenaValida } from '../../core/contrasena';
import { TEXTOS } from '../../core/textos';
import { BotonStaff } from '../../shared/ui/boton-staff';
import { Campo, SOLO_CODIGO } from '../../shared/ui/campo';
import { Dialogo } from '../../shared/ui/dialogo';

/** Lo que el modal necesita saber de la cuenta de esta sesión cuando es «Mi cuenta». */
export interface MiCuenta {
  nombre: string;
  correo: string;
  rol: 'ninguno' | 'admin' | 'superadmin';
  partidaEnCurso?: boolean;
}

const SEGUNDOS_PARA_REENVIAR = 30;

/**
 * El modal pequeño sobre la lista de Usuarios (Figma 22 · J5, J5b, J5d). Es el mismo para editar a otra cuenta (`editar`) y para
 * «Mi cuenta» (`yo`). Cambiar el correo manda un código de 6 números al correo NUEVO y el cambio vale al confirmarlo. Las acciones
 * sensibles piden la contraseña de quien actúa; el servidor la verifica y decide: aquí solo se avisa antes de mandarla.
 */
@Component({
  selector: 'app-modal-cuenta',
  imports: [Dialogo, BotonStaff, Campo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="velo">
      <div
        class="modal"
        appDialogo
        (cerrar)="cerrar.emit()"
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-titulo"
      >
        @if (paso() === 'form') {
          <div class="cab">
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="12" cy="8" r="4" stroke="var(--color-gold-500)" stroke-width="2" />
              <path
                d="M4 21c0-4 3.6-6 8-6s8 2 8 6"
                stroke="var(--color-gold-500)"
                stroke-width="2"
                stroke-linecap="round"
              />
            </svg>
            <div>
              <h2 id="modal-titulo" class="titulo">
                {{ modo() === 'yo' ? t.tituloYo : t.tituloEditar }}
              </h2>
              <p class="sub">{{ subtitulo() }}</p>
            </div>
          </div>

          @if (modo() === 'yo') {
            <app-campo
              [etiqueta]="t.contrasenaActual"
              tipo="password"
              autocompletar="current-password"
              [(valor)]="actual"
            />
            <p class="ayuda">{{ t.contrasenaActualAyuda }}</p>
          }

          <app-campo [etiqueta]="t.nombre" [largoMaximo]="60" [(valor)]="nombre" />

          <app-campo
            [etiqueta]="t.correo"
            tipo="email"
            modo="email"
            autocompletar="off"
            [(valor)]="correo"
          />
          <p class="ayuda">{{ t.correoAyuda }}</p>

          @if (modo() === 'yo') {
            <app-campo
              [etiqueta]="t.contrasena"
              tipo="password"
              autocompletar="new-password"
              [(valor)]="nueva"
            />
            <p class="ayuda">{{ t.contrasenaNuevaAyuda }}</p>
          }

          @if (modo() === 'editar' || rolActual() !== 'ninguno') {
            <div class="grupo">
              <span class="c-rotulo etiqueta">{{ t.rol }}</span>
              @if (modo() === 'yo') {
                <p class="rol-fijo">
                  <span class="chip" [class.oro]="rolActual() === 'superadmin'">{{
                    lista.roles[rolActual()]
                  }}</span>
                  @if (rolActual() === 'superadmin') {
                    <span>{{ t.superadminNota }}</span>
                  }
                </p>
              } @else {
                <div class="selector" role="radiogroup" [attr.aria-label]="t.rol">
                  @for (r of rolesAsignables; track r) {
                    <button
                      type="button"
                      role="radio"
                      class="opcion"
                      [class.activa]="rol() === r"
                      [attr.aria-checked]="rol() === r"
                      (click)="rol.set(r)"
                    >
                      {{ t.roles[r] }}
                    </button>
                  }
                </div>
              }
            </div>
          }

          @if (modo() === 'editar') {
            <app-campo
              [etiqueta]="t.tuContrasena"
              tipo="password"
              autocompletar="current-password"
              [(valor)]="actual"
            />
            <p class="ayuda">{{ t.tuContrasenaAyuda }}</p>
          }

          @if (error(); as e) {
            <p class="error" role="alert">{{ e }}</p>
          }

          <app-boton-staff tipo="accion" [esperando]="trabajando()" (pulsar)="guardar()">{{
            t.guardar
          }}</app-boton-staff>
          <app-boton-staff
            tipo="secundario"
            [deshabilitado]="trabajando()"
            (pulsar)="cerrar.emit()"
            >{{ t.cancelar }}</app-boton-staff
          >

          @if (modo() === 'editar') {
            <hr />
            <button
              type="button"
              class="eliminar"
              [disabled]="trabajando()"
              (click)="eliminar.emit()"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
              {{ t.eliminar }}
            </button>
          }

          @if (modo() === 'yo' && rolActual() !== 'superadmin') {
            <hr />
            <app-boton-staff
              tipo="peligro"
              [deshabilitado]="trabajando()"
              (pulsar)="eliminar.emit()"
              >{{ t.eliminarMia }}</app-boton-staff
            >
            <p class="ayuda">{{ t.eliminarMiaAyuda }}</p>
          }
        } @else {
          <div class="cab">
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect
                x="3"
                y="5"
                width="18"
                height="14"
                rx="2"
                stroke="var(--color-gold-500)"
                stroke-width="2"
              />
              <path
                d="m3 7 9 6 9-6"
                stroke="var(--color-gold-500)"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
            <h2 id="modal-titulo" class="titulo">{{ c.titulo }}</h2>
          </div>
          <p class="cuerpo">{{ c.detalle(correoLimpio()) }}</p>
          <app-campo
            [etiqueta]="c.etiqueta"
            modo="numeric"
            autocompletar="one-time-code"
            [largoMaximo]="6"
            [normalizar]="soloCodigo"
            [(valor)]="codigo"
            (enter)="confirmarCodigo()"
          />
          @if (error(); as e) {
            <p class="error" role="alert">{{ e }}</p>
          }
          <p class="ayuda">{{ c.nota }}</p>
          <app-boton-staff
            tipo="accion"
            [esperando]="trabajando()"
            [deshabilitado]="codigo().length !== 6"
            (pulsar)="confirmarCodigo()"
            >{{ c.confirmar }}</app-boton-staff
          >
          <app-boton-staff
            tipo="secundario"
            [deshabilitado]="trabajando() || espera() > 0"
            (pulsar)="reenviar()"
          >
            {{ espera() > 0 ? c.reenviarEn(espera()) : c.reenviar }}
          </app-boton-staff>
          <app-boton-staff
            tipo="secundario"
            [deshabilitado]="trabajando()"
            (pulsar)="cerrar.emit()"
            >{{ c.cancelar }}</app-boton-staff
          >
        }
      </div>
    </div>
  `,
  styles: `
    .velo {
      position: fixed;
      inset: 0;
      z-index: 50;
      display: grid;
      place-items: start center;
      padding: 24px 16px;
      overflow-y: auto;
      background: rgb(0 0 0 / 60%);
    }
    .modal {
      display: flex;
      flex-direction: column;
      gap: 12px;
      width: min(100%, 350px);
      padding: 18px 16px 16px;
      border: 2px solid var(--border-default);
      border-radius: 24px;
      background: var(--bg-surface);
      color: var(--text-primary);
    }
    .cab {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .titulo {
      margin: 0;
      font: 400 28px/1 var(--fuente-titulo);
      color: var(--text-accent);
    }
    .sub {
      margin: 0;
      font-size: 14px;
      font-weight: 700;
      color: var(--text-secondary);
      overflow-wrap: anywhere;
    }
    .cuerpo {
      margin: 0;
      font-size: 16px;
      font-weight: 700;
      overflow-wrap: anywhere;
    }
    .ayuda {
      margin: -6px 0 0;
      font-size: 14px;
      font-weight: 700;
      color: var(--text-secondary);
    }
    .error {
      margin: 0;
      font-size: 15px;
      font-weight: 700;
      color: var(--color-red-500);
    }
    .grupo {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .etiqueta {
      color: var(--text-secondary);
    }
    .selector {
      display: flex;
      gap: 8px;
    }
    .opcion {
      flex: 1;
      min-height: 48px;
      border: 2px solid var(--border-default);
      border-radius: 12px;
      background: var(--bg-base);
      color: var(--text-accent);
      font: 400 20px/1 var(--fuente-titulo);
      cursor: pointer;
    }
    .opcion.activa {
      border-color: var(--color-gold-500);
      background: var(--color-gold-500);
      color: var(--color-indigo-900);
    }
    .rol-fijo {
      display: flex;
      align-items: center;
      gap: 10px;
      margin: 0;
      padding: 12px;
      border: 2px solid var(--border-default);
      border-radius: 12px;
      background: var(--bg-base);
      font-size: 14px;
      font-weight: 700;
      color: var(--text-secondary);
    }
    .chip {
      padding: 4px 10px;
      border: 1.5px solid var(--border-default);
      border-radius: 16px;
      font-size: 12px;
      font-weight: 800;
      color: var(--text-accent);
    }
    .chip.oro {
      border-color: var(--color-gold-500);
      background: var(--color-gold-500);
      color: var(--color-indigo-900);
    }
    hr {
      width: 100%;
      border: 0;
      border-top: 1px solid var(--border-default);
    }
    .eliminar {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      min-height: 48px;
      padding-top: 6px;
      border: 0;
      background: none;
      color: var(--color-red-500);
      font: 400 20px/1 var(--fuente-titulo);
      cursor: pointer;
    }
    .eliminar:disabled {
      opacity: 0.4;
    }
  `,
})
export class ModalCuenta implements OnInit, OnDestroy {
  private readonly api = inject(API_USUARIOS);

  readonly modo = input.required<'editar' | 'yo'>();
  readonly usuario = input<UsuarioAdmin | null>(null);
  readonly yo = input<MiCuenta | null>(null);

  readonly cerrar = output<void>();
  readonly guardado = output<void>();
  readonly eliminar = output<void>();
  readonly sesionVencida = output<void>();

  protected readonly t = TEXTOS.admin.modal;
  protected readonly c = TEXTOS.admin.codigo;
  protected readonly lista = TEXTOS.admin.lista;
  protected readonly rolesAsignables: RolAsignable[] = ['ninguno', 'admin'];
  protected readonly soloCodigo = SOLO_CODIGO;

  protected readonly nombre = signal('');
  protected readonly correo = signal('');
  protected readonly nueva = signal('');
  protected readonly actual = signal('');
  protected readonly rol = signal<RolAsignable>('ninguno');
  protected readonly codigo = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly trabajando = signal(false);
  protected readonly paso = signal<'form' | 'codigo'>('form');
  protected readonly espera = signal(0);

  protected readonly subtitulo = computed(
    () => (this.modo() === 'yo' ? this.yo()?.nombre : this.usuario()?.nombre) ?? '',
  );
  protected readonly rolActual = computed(() =>
    this.modo() === 'yo' ? (this.yo()?.rol ?? 'ninguno') : (this.usuario()?.rol ?? 'ninguno'),
  );
  protected readonly correoLimpio = computed(() => this.correo().trim().toLowerCase());

  private nombre0 = '';
  private correo0 = '';
  private rol0: RolAsignable = 'ninguno';
  private reloj: ReturnType<typeof setInterval> | null = null;

  ngOnInit(): void {
    const origen = this.modo() === 'yo' ? this.yo() : this.usuario();
    this.nombre0 = origen?.nombre ?? '';
    this.correo0 = origen?.correo ?? '';
    this.rol0 = origen?.rol === 'admin' ? 'admin' : 'ninguno';
    this.nombre.set(this.nombre0);
    this.correo.set(this.correo0);
    this.rol.set(this.rol0);
  }

  ngOnDestroy(): void {
    if (this.reloj) clearInterval(this.reloj);
  }

  private get objetivo() {
    return this.modo() === 'yo' ? null : (this.usuario()?.id ?? '');
  }

  protected async guardar(): Promise<void> {
    if (this.trabajando()) return;
    const cambioNombre = this.nombre().trim() !== this.nombre0;
    const cambioCorreo = this.correoLimpio() !== this.correo0.toLowerCase();
    const cambioRol = this.modo() === 'editar' && this.rol() !== this.rol0;
    const cambioClave = this.modo() === 'yo' && this.nueva() !== '';
    const pideClave = cambioCorreo || cambioRol || cambioClave;

    if (!cambioNombre && !pideClave) return this.fallo(this.t.sinCambios);
    if (cambioNombre && (!this.nombre().trim() || this.nombre().trim().length > 60))
      return this.fallo(this.t.nombreMalo);
    if (pideClave && !this.actual()) return this.fallo(this.t.escribeTuContrasena);
    if (cambioClave && !contrasenaValida(this.nueva()))
      return this.fallo(this.t.contrasenaNuevaMala);

    this.error.set(null);
    this.trabajando.set(true);
    try {
      if (cambioNombre) {
        if (!(await this.paso1(await this.api.cambiarNombre(this.objetivo, this.nombre().trim()))))
          return;
        this.nombre0 = this.nombre().trim();
      }
      if (cambioRol) {
        if (
          !(await this.paso1(
            await this.api.ponerRol(this.objetivo!, this.rol() as RolAsignable, this.actual()),
          ))
        )
          return;
        this.rol0 = this.rol();
      }
      if (cambioClave) {
        if (!(await this.paso1(await this.api.cambiarContrasena(this.actual(), this.nueva()))))
          return;
        this.nueva.set('');
      }
      if (cambioCorreo) {
        if (
          !(await this.paso1(
            await this.api.pedirCorreo(this.objetivo, this.actual(), this.correoLimpio()),
          ))
        )
          return;
        this.codigo.set('');
        this.paso.set('codigo');
        this.arrancarEspera();
        return;
      }
      this.guardado.emit();
    } finally {
      this.trabajando.set(false);
    }
  }

  protected async confirmarCodigo(): Promise<void> {
    if (this.trabajando() || this.codigo().length !== 6) return;
    this.error.set(null);
    this.trabajando.set(true);
    try {
      if (
        await this.paso1(
          await this.api.confirmarCorreo(this.objetivo, this.actual(), this.codigo()),
        )
      )
        this.guardado.emit();
    } finally {
      this.trabajando.set(false);
    }
  }

  protected async reenviar(): Promise<void> {
    if (this.trabajando() || this.espera() > 0) return;
    this.error.set(null);
    this.trabajando.set(true);
    try {
      if (
        await this.paso1(
          await this.api.pedirCorreo(this.objetivo, this.actual(), this.correoLimpio()),
        )
      )
        this.arrancarEspera();
    } finally {
      this.trabajando.set(false);
    }
  }

  /** True si salió bien; si no, deja el aviso en pantalla. */
  private async paso1(r: ResultadoAdmin): Promise<boolean> {
    if (r === 'ok') return true;
    if (r === 'sinPermiso') this.sesionVencida.emit();
    this.fallo(this.mensaje(r));
    return false;
  }

  private mensaje(r: ResultadoAdmin): string {
    const t = this.t;
    switch (r) {
      case 'contrasena':
        return t.contrasenaMala;
      case 'invalido':
        return this.paso() === 'codigo'
          ? t.correoMalo
          : this.correoLimpio() !== this.correo0.toLowerCase()
            ? t.correoMalo
            : t.contrasenaNuevaMala;
      case 'codigo':
        return this.c.malo;
      case 'enUso':
        return t.correoEnUso;
      case 'superadmin':
        return t.superadmin;
      case 'propia':
        return t.propia;
      case 'noExiste':
        return t.noExiste;
      case 'bloqueado':
        return t.bloqueado;
      default:
        return t.error;
    }
  }

  private fallo(texto: string): void {
    this.error.set(texto);
  }

  private arrancarEspera(): void {
    if (this.reloj) clearInterval(this.reloj);
    this.espera.set(SEGUNDOS_PARA_REENVIAR);
    this.reloj = setInterval(() => {
      this.espera.update((s) => Math.max(0, s - 1));
      if (this.espera() === 0 && this.reloj) clearInterval(this.reloj);
    }, 1000);
  }
}
