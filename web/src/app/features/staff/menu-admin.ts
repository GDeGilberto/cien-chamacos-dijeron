import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { Router } from '@angular/router';
import { API_CUENTAS } from '../../core/api-cuentas';
import { Sesion } from '../../core/api-juego';
import { TEXTOS } from '../../core/textos';
import { Dialogo } from '../../shared/ui/dialogo';

/**
 * El botón «ADMIN» y el menú de administración (Figma 22 · J3). «ADMIN» solo aparece si la cuenta de esta sesión es admin o superadmin; una cuenta sin rol ve «MI CUENTA» (Figma 22 · K4);
 * quien entró con el PIN o con un código de sala no pregunta nada. El servidor vuelve a comprobar el rol en cada llamada: esconder
 * el botón no protege nada, solo evita enseñar lo que no se puede usar.
 */
@Component({
  selector: 'app-menu-admin',
  imports: [Dialogo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (esAdmin()) {
      <button type="button" class="pildora c-rotulo" (click)="abierto.set(true)">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          <path d="m9 12 2 2 4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        {{ t.boton }}
      </button>
    }

    @if (soloCuenta()) {
      <button type="button" class="pildora c-rotulo" (click)="ir('/cuenta/mi-cuenta')">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          <circle cx="12" cy="7" r="4" stroke="currentColor" stroke-width="2" />
        </svg>
        {{ t.botonCuenta }}
      </button>
    }

    @if (abierto()) {
      <div class="velo">
        <div class="modal" appDialogo (cerrar)="abierto.set(false)" role="dialog" aria-modal="true" aria-labelledby="admin-titulo">
          <h2 id="admin-titulo" class="titulo">{{ t.titulo }}</h2>
          <button type="button" class="opcion" (click)="ir('/staff/preguntas')">
            <span class="texto"><b>{{ t.preguntas.nombre }}</b><small>{{ t.preguntas.detalle }}</small></span>
            <span aria-hidden="true">›</span>
          </button>
          <button type="button" class="opcion" (click)="ir('/admin/usuarios')">
            <span class="texto"><b>{{ t.usuarios.nombre }}</b><small>{{ t.usuarios.detalle }}</small></span>
            <span aria-hidden="true">›</span>
          </button>
          <button type="button" class="opcion" (click)="ir('/admin/sesiones')">
            <span class="texto"><b>{{ t.sesiones.nombre }}</b><small>{{ t.sesiones.detalle }}</small></span>
            <span aria-hidden="true">›</span>
          </button>
          <button type="button" class="opcion" (click)="ir('/admin/cuenta')">
            <span class="texto"><b>{{ t.cuenta.nombre }}</b><small>{{ t.cuenta.detalle }}</small></span>
            <span aria-hidden="true">›</span>
          </button>
          <button type="button" class="cerrar" (click)="abierto.set(false)">{{ t.cerrar }}</button>
        </div>
      </div>
    }
  `,
  styles: `
    .pildora { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; padding: 0 12px; border: 2px solid var(--border-default); border-radius: 999px; background: none; color: var(--color-gold-500); cursor: pointer; }
    .velo { position: fixed; inset: 0; z-index: 40; display: grid; place-items: center; padding: 16px; background: rgb(0 0 0 / 70%); }
    .modal { display: flex; flex-direction: column; gap: 10px; width: min(100%, 440px); max-height: 100%; overflow-y: auto; padding: 18px 16px; border: 2px solid var(--border-default); border-radius: 18px; background: var(--bg-surface); color: var(--text-primary); }
    .titulo { margin: 0 0 4px; font: 400 26px/1 var(--fuente-titulo); color: var(--text-accent); }
    .opcion { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 64px; padding: 10px 14px; border: 2px solid var(--border-default); border-radius: var(--radius-lg); background: var(--bg-base); color: var(--text-primary); text-align: left; cursor: pointer; }
    .opcion:disabled { opacity: 0.55; cursor: default; }
    .texto { display: flex; flex-direction: column; gap: 2px; }
    .texto b { font: 400 22px/1 var(--fuente-titulo); }
    .texto small { font-size: 14px; color: var(--text-secondary); }
    .marca { color: var(--text-secondary); }
    .cerrar { min-height: 52px; border: 2px solid var(--border-default); border-radius: var(--radius-lg); background: var(--bg-surface); color: var(--text-primary); font: 400 22px/1 var(--fuente-titulo); cursor: pointer; }
  `,
})
export class MenuAdmin implements OnInit {
  private readonly api = inject(API_CUENTAS);
  private readonly sesion = inject(Sesion);
  private readonly router = inject(Router);

  protected readonly t = TEXTOS.admin;
  protected readonly esAdmin = signal(false);
  protected readonly abierto = signal(false);
  /** Cuenta sin rol (Figma 22 · K4): en vez de «ADMIN», «MI CUENTA» abre su cuenta directo. */
  protected readonly soloCuenta = signal(false);

  async ngOnInit(): Promise<void> {
    // Solo quien entró con su cuenta puede ser admin: con el PIN o un código de sala no hace falta ni preguntar.
    if (!this.sesion.dueno()) return;
    if (await this.api.accesoAdmin()) return this.esAdmin.set(true);
    // Sin rol, pero con cuenta: puede cambiar sus datos o eliminarla desde «Mi cuenta» (R-ADM-12, R-ADM-28).
    this.soloCuenta.set((await this.api.yo()) !== null);
  }

  protected async ir(ruta: string) {
    this.abierto.set(false);
    await this.router.navigateByUrl(ruta);
  }
}
