import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { API_CUENTAS, ApiCuentas, DatosDeCuenta } from '../../core/api-cuentas';
import { Sesion } from '../../core/api-juego';
import { AVISO_CUENTA_ELIMINADA } from '../../core/cuenta-eliminada';
import {
  API_USUARIOS,
  ApiUsuarios,
  ApiUsuariosHttp,
  ResultadoAdmin,
} from '../../core/api-usuarios';
import { TEXTOS } from '../../core/textos';
import { PantallaMiCuenta } from './mi-cuenta';

const T = TEXTOS.admin;
const ANA: DatosDeCuenta = {
  nombre: 'Ana',
  correo: 'ana@correo.com',
  rol: 'ninguno',
  partidaEnCurso: false,
};

async function montar(datos: DatosDeCuenta | null, eliminar: ResultadoAdmin = 'ok') {
  const api = { eliminar: vi.fn(async (): Promise<ResultadoAdmin> => eliminar) };
  const sesion = { olvidarTodo: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: API_CUENTAS, useValue: { yo: async () => datos } as unknown as ApiCuentas },
      { provide: API_USUARIOS, useValue: api as unknown as ApiUsuarios },
      { provide: Sesion, useValue: sesion },
    ],
  });
  const navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const f = TestBed.createComponent(PantallaMiCuenta);
  const el = f.nativeElement as HTMLElement;
  const asentar = async () => {
    for (let i = 0; i < 3; i++) {
      f.detectChanges();
      await f.whenStable();
    }
  };
  await asentar();
  const boton = (texto: string) => {
    const dentro = el.querySelector('[role=dialog], [role=alertdialog]') ?? el;
    return [...dentro.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      (b.textContent ?? '').includes(texto),
    )!;
  };
  const escribirClave = async (valor: string) => {
    const i = el.querySelector<HTMLInputElement>('input[type=password]')!;
    i.value = valor;
    i.dispatchEvent(new Event('input'));
    await asentar();
  };
  return { el, api, sesion, navegar, asentar, boton, escribirClave };
}

describe('Mi cuenta para cualquier cuenta (Figma 22 · K1, K2, K3; R-ADM-28)', () => {
  it('sin sesión de cuenta vuelve a /entrar', async () => {
    const { navegar } = await montar(null);
    expect(navegar).toHaveBeenCalledWith('/entrar', { replaceUrl: true });
  });

  it('K1: una cuenta normal ve «Eliminar mi cuenta» al fondo y no ve el campo de rol', async () => {
    const { el, boton } = await montar(ANA);
    expect(boton(T.modal.eliminarMia)).toBeTruthy();
    expect(el.textContent).toContain(T.modal.eliminarMiaAyuda);
    expect(el.textContent).not.toContain(T.modal.rol);
  });

  it('K1: el superadmin no ve la zona: su cuenta no se puede eliminar', async () => {
    const { el } = await montar({ ...ANA, rol: 'superadmin' });
    expect(el.textContent).not.toContain(T.modal.eliminarMia);
  });

  it('K2: pide la contraseña, la manda y, al terminar, olvida la sesión y vuelve a /entrar con el aviso', async () => {
    const { el, api, sesion, navegar, asentar, boton, escribirClave } = await montar(ANA);
    boton(T.modal.eliminarMia).click();
    await asentar();
    const dialogo = el.querySelector('[role=alertdialog]')!;
    expect(dialogo.textContent).toContain(T.eliminarCuenta.propia.titulo);
    expect(dialogo.textContent).not.toContain(T.eliminarCuenta.propia.enPartida);

    boton(T.eliminarCuenta.propia.eliminar).click();
    await asentar();
    expect(api.eliminar).not.toHaveBeenCalled();
    expect(el.querySelector('[role=alert]')?.textContent).toContain(T.modal.escribeTuContrasena);

    await escribirClave('Clave12345');
    boton(T.eliminarCuenta.propia.eliminar).click();
    await asentar();
    expect(api.eliminar).toHaveBeenCalledWith(null, 'Clave12345');
    expect(sesion.olvidarTodo).toHaveBeenCalled();
    expect(navegar).toHaveBeenCalledWith('/entrar', {
      replaceUrl: true,
      state: { aviso: AVISO_CUENTA_ELIMINADA },
    });
  });

  it('K2: avisa si hay una partida en curso', async () => {
    const { el, asentar, boton } = await montar({ ...ANA, partidaEnCurso: true });
    boton(T.modal.eliminarMia).click();
    await asentar();
    expect(el.querySelector('[data-testid=partida-en-curso]')?.textContent).toContain(
      T.eliminarCuenta.propia.enPartida,
    );
  });

  it('K2: con la contraseña equivocada avisa y no sale', async () => {
    const { el, sesion, navegar, asentar, boton, escribirClave } = await montar(ANA, 'contrasena');
    boton(T.modal.eliminarMia).click();
    await asentar();
    await escribirClave('mala');
    boton(T.eliminarCuenta.propia.eliminar).click();
    await asentar();
    expect(el.querySelector('[role=alert]')?.textContent).toContain(T.modal.contrasenaMala);
    expect(sesion.olvidarTodo).not.toHaveBeenCalled();
    expect(navegar).not.toHaveBeenCalledWith('/entrar', expect.anything());
  });

  it('K2: «Cancelar» regresa a Mi cuenta sin llamar al servidor', async () => {
    const { el, api, asentar, boton } = await montar(ANA);
    boton(T.modal.eliminarMia).click();
    await asentar();
    boton(T.eliminarCuenta.cancelar).click();
    await asentar();
    expect(el.querySelector('[role=alertdialog]')).toBeNull();
    expect(boton(T.modal.eliminarMia)).toBeTruthy();
    expect(api.eliminar).not.toHaveBeenCalled();
  });
});

describe('ApiUsuariosHttp.eliminar', () => {
  it('con null elimina la cuenta propia: DELETE /api/cuentas/yo con la contraseña', async () => {
    const f = vi.fn(async () => new Response(null, { status: 204 }));
    const r = await new ApiUsuariosHttp(f as unknown as typeof fetch).eliminar(null, 'Clave12345');
    expect(r).toBe('ok');
    expect(f).toHaveBeenCalledWith(
      '/api/cuentas/yo',
      expect.objectContaining({
        method: 'DELETE',
        body: JSON.stringify({ contrasenaActual: 'Clave12345' }),
      }),
    );
  });

  it('con un id elimina a esa cuenta (administración) y el superadmin responde «superadmin»', async () => {
    const f = vi.fn(
      async () => new Response(JSON.stringify({ error: 'superadmin' }), { status: 403 }),
    );
    const r = await new ApiUsuariosHttp(f as unknown as typeof fetch).eliminar('abc', 'x');
    expect(r).toBe('superadmin');
    expect(f).toHaveBeenCalledWith(
      '/api/admin/usuarios/abc',
      expect.objectContaining({ method: 'DELETE' }),
    );
  });
});
