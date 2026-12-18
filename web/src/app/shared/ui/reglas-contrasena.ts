import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { REGLAS_DE_CONTRASENA } from '../../core/contrasena';
import { TEXTOS } from '../../core/textos';

/** Lo que le falta a la contraseña que se está escribiendo: cada renglón se marca solo cuando se cumple. */
@Component({
  selector: 'app-reglas-contrasena',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="c-cuerpo" aria-label="Reglas de la contraseña">
      @for (r of reglas(); track r.id) {
        <li [class.cumple]="r.cumple">
          <span class="marca" aria-hidden="true">{{ r.cumple ? '✓' : '○' }}</span>
          {{ r.texto }}
          <span class="sr">: {{ r.cumple ? t.cumple : t.falta }}</span>
        </li>
      }
    </ul>
  `,
  styles: `
    ul {
      display: flex;
      flex-direction: column;
      gap: 2px;
      margin: 0;
      padding: 0;
      list-style: none;
      font-size: 14px;
      color: var(--text-secondary);
    }
    li.cumple {
      color: var(--text-success);
    }
    .marca {
      display: inline-block;
      width: 18px;
      font-weight: 700;
    }
    .sr {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
  `,
})
export class ReglasContrasena {
  readonly contrasena = input('');
  protected readonly t = TEXTOS.cuentas.reglas;
  protected readonly reglas = computed(() => REGLAS_DE_CONTRASENA.map((r) => ({ id: r.id, texto: r.texto, cumple: r.cumple(this.contrasena()) })));
}
