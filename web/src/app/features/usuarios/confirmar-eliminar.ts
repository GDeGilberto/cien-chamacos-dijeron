import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { API_USUARIOS, UsuarioAdmin } from '../../core/api-usuarios';
import { TEXTOS } from '../../core/textos';
import { BotonStaff } from '../../shared/ui/boton-staff';
import { Campo } from '../../shared/ui/campo';
import { Dialogo } from '../../shared/ui/dialogo';
import { MiCuenta } from './modal-cuenta';

/**
 * «¿Eliminar a …?» (Figma 22 · J5c). Pide la contraseña de quien actúa y avisa si la cuenta tiene una partida en curso (R-ADM-10, R-ADM-11).
 * Con `yo` es «¿Eliminar tu cuenta?» (Figma 22 · K2, R-ADM-28): la cuenta de esta sesión se elimina a sí misma.
 */
@Component({
  selector: 'app-confirmar-eliminar',
  imports: [Dialogo, BotonStaff, Campo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="velo">
      <div
        class="modal"
        appDialogo
        (cerrar)="cancelar.emit()"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="eliminar-titulo"
      >
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M12 3 2 20h20L12 3Z"
            stroke="var(--color-red-500)"
            stroke-width="2"
            stroke-linejoin="round"
          />
          <path
            d="M12 10v4M12 17h.01"
            stroke="var(--color-red-500)"
            stroke-width="2"
            stroke-linecap="round"
          />
        </svg>
        <h2 id="eliminar-titulo" class="titulo">
          {{ propia() ? t.propia.titulo : t.titulo(nombre()) }}
        </h2>
        <p class="cuerpo">{{ propia() ? t.propia.detalle : t.detalle }}</p>
        @if (enPartida()) {
          <p class="aviso" data-testid="partida-en-curso">
            {{ propia() ? t.propia.enPartida : t.enPartida(nombre()) }}
          </p>
        }
        <app-campo
          [etiqueta]="t.tuContrasena"
          tipo="password"
          autocompletar="current-password"
          [(valor)]="contrasena"
          (enter)="eliminar()"
        />
        @if (error(); as e) {
          <p class="error" role="alert">{{ e }}</p>
        }
        <app-boton-staff
          tipo="secundario"
          [deshabilitado]="trabajando()"
          (pulsar)="cancelar.emit()"
          >{{ t.cancelar }}</app-boton-staff
        >
        <app-boton-staff tipo="peligro" [esperando]="trabajando()" (pulsar)="eliminar()">{{
          propia() ? t.propia.eliminar : t.eliminar
        }}</app-boton-staff>
      </div>
    </div>
  `,
  styles: `
    .velo {
      position: fixed;
      inset: 0;
      z-index: 60;
      display: grid;
      place-items: center;
      padding: 16px;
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
    .titulo {
      margin: 0;
      font: 400 28px/1.1 var(--fuente-titulo);
      color: var(--text-accent);
      overflow-wrap: anywhere;
    }
    .cuerpo {
      margin: 0;
      font-size: 16px;
      font-weight: 700;
    }
    .aviso {
      margin: 0;
      font-size: 15px;
      font-weight: 800;
      color: var(--color-gold-500);
    }
    .error {
      margin: 0;
      font-size: 15px;
      font-weight: 700;
      color: var(--color-red-500);
    }
  `,
})
export class ConfirmarEliminar {
  private readonly api = inject(API_USUARIOS);

  readonly usuario = input<UsuarioAdmin | null>(null);
  readonly yo = input<MiCuenta | null>(null);
  readonly cancelar = output<void>();
  readonly eliminada = output<void>();
  readonly sesionVencida = output<void>();

  protected readonly propia = computed(() => this.yo() !== null);
  protected readonly nombre = computed(() => this.usuario()?.nombre ?? '');
  protected readonly enPartida = computed(() =>
    this.propia() ? this.yo()?.partidaEnCurso === true : this.usuario()?.partidaEnCurso === true,
  );
  protected readonly t = TEXTOS.admin.eliminarCuenta;
  protected readonly m = TEXTOS.admin.modal;
  protected readonly contrasena = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly trabajando = signal(false);

  protected async eliminar(): Promise<void> {
    if (this.trabajando()) return;
    if (!this.contrasena()) return this.error.set(this.m.escribeTuContrasena);
    this.error.set(null);
    this.trabajando.set(true);
    try {
      const r = await this.api.eliminar(
        this.propia() ? null : (this.usuario()?.id ?? ''),
        this.contrasena(),
      );
      if (r === 'ok' || r === 'noExiste') return this.eliminada.emit();
      if (r === 'sinPermiso') this.sesionVencida.emit();
      this.error.set(
        r === 'contrasena'
          ? this.m.contrasenaMala
          : r === 'superadmin'
            ? this.m.superadmin
            : r === 'propia'
              ? this.m.propia
              : r === 'bloqueado'
                ? this.m.bloqueado
                : this.m.error,
      );
    } finally {
      this.trabajando.set(false);
    }
  }
}
