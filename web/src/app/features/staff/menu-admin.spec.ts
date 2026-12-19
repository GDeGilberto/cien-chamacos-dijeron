import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { API_CUENTAS, ApiCuentas } from '../../core/api-cuentas';
import { Sesion } from '../../core/api-juego';
import { TEXTOS } from '../../core/textos';
import { MenuAdmin } from './menu-admin';

const T = TEXTOS.admin;

async function montar(opciones: { dueno: boolean; admin: boolean }) {
  const acceso = vi.fn(async () => opciones.admin);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: API_CUENTAS, useValue: { accesoAdmin: acceso } as unknown as ApiCuentas },
      { provide: Sesion, useValue: { dueno: () => opciones.dueno } },
    ],
  });
  const navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const f: ComponentFixture<MenuAdmin> = TestBed.createComponent(MenuAdmin);
  f.detectChanges();
  await f.whenStable();
  f.detectChanges();
  const el = f.nativeElement as HTMLElement;
  const tocar = async (texto: string | RegExp) => {
    [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) => (b.textContent ?? '').match(texto))!.click();
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
  };
  return { el, acceso, navegar, tocar };
}

describe('MenuAdmin (Figma 22 · J3)', () => {
  it('un admin ve el botón ADMIN y su menú con todas las opciones habilitadas', async () => {
    const { el, tocar } = await montar({ dueno: true, admin: true });
    expect(el.textContent).toContain(T.boton);
    await tocar(T.boton);
    expect(el.querySelector('[role=dialog]')).toBeTruthy();
    const opciones = [...el.querySelectorAll<HTMLButtonElement>('.opcion')];
    expect(opciones.map((o) => o.disabled)).toEqual([false, false, false, false]);
    expect(el.textContent).toContain(T.preguntas.detalle);
  });

  it('Preguntas lleva a /staff/preguntas y cierra el menú', async () => {
    const { el, tocar, navegar } = await montar({ dueno: true, admin: true });
    await tocar(T.boton);
    await tocar(T.preguntas.nombre);
    expect(navegar).toHaveBeenCalledWith('/staff/preguntas');
    expect(el.querySelector('[role=dialog]')).toBeNull();
  });

  it('Usuarios, Sesiones activas y Mi cuenta llevan a sus pantallas', async () => {
    const { tocar, navegar } = await montar({ dueno: true, admin: true });
    await tocar(T.boton);
    await tocar(T.usuarios.nombre);
    expect(navegar).toHaveBeenLastCalledWith('/admin/usuarios');
    await tocar(T.boton);
    await tocar(T.sesiones.nombre);
    expect(navegar).toHaveBeenLastCalledWith('/admin/sesiones');
    await tocar(T.boton);
    await tocar(T.cuenta.nombre);
    expect(navegar).toHaveBeenLastCalledWith('/admin/cuenta');
  });

  it('CERRAR cierra el menú sin ir a ningún lado', async () => {
    const { el, tocar, navegar } = await montar({ dueno: true, admin: true });
    await tocar(T.boton);
    await tocar(T.cerrar);
    expect(el.querySelector('[role=dialog]')).toBeNull();
    expect(navegar).not.toHaveBeenCalled();
  });

  it('una cuenta sin rol no ve el botón', async () => {
    const { el } = await montar({ dueno: true, admin: false });
    expect(el.textContent).not.toContain(T.boton);
  });

  it('quien entró con el PIN o con un código no pregunta ni ve el botón', async () => {
    const { el, acceso } = await montar({ dueno: false, admin: true });
    expect(acceso).not.toHaveBeenCalled();
    expect(el.textContent).not.toContain(T.boton);
  });
});
