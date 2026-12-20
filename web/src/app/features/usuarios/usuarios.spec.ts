import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { API_CUENTAS, ApiCuentas } from '../../core/api-cuentas';
import { Sesion } from '../../core/api-juego';
import { AVISO_CUENTA_ELIMINADA } from '../../core/cuenta-eliminada';
import {
  API_USUARIOS,
  ApiUsuarios,
  PaginaDeUsuarios,
  ResultadoAdmin,
  UsuarioAdmin,
} from '../../core/api-usuarios';
import { TEXTOS } from '../../core/textos';
import { PantallaUsuarios } from './usuarios';

const T = TEXTOS.admin;

const GENTE: UsuarioAdmin[] = [
  {
    id: 'g',
    nombre: 'Gilberto',
    correo: 'tu@correo.com',
    rol: 'superadmin',
    esYo: true,
    partidaEnCurso: false,
  },
  {
    id: 'a',
    nombre: 'Ana',
    correo: 'ana@correo.com',
    rol: 'admin',
    esYo: false,
    partidaEnCurso: false,
  },
  {
    id: 'l',
    nombre: 'Luis',
    correo: 'luis@correo.com',
    rol: 'ninguno',
    esYo: false,
    partidaEnCurso: true,
  },
  {
    id: 's',
    nombre: 'Dueño',
    correo: 'dueno@correo.com',
    rol: 'superadmin',
    esYo: false,
    partidaEnCurso: false,
  },
];

function fakeApi(sobre: Partial<ApiUsuarios> = {}) {
  const api = {
    listar: vi.fn(async (buscar: string): Promise<PaginaDeUsuarios | 'sinPermiso' | null> => {
      const q = buscar.trim().toLowerCase();
      const usuarios = GENTE.filter(
        (u) => !q || u.nombre.toLowerCase().includes(q) || u.correo.includes(q),
      );
      return { usuarios, total: usuarios.length, pagina: 1 };
    }),
    cambiarNombre: vi.fn(async (): Promise<ResultadoAdmin> => 'ok'),
    ponerRol: vi.fn(async (): Promise<ResultadoAdmin> => 'ok'),
    eliminar: vi.fn(async (): Promise<ResultadoAdmin> => 'ok'),
    pedirCorreo: vi.fn(async (): Promise<ResultadoAdmin> => 'ok'),
    confirmarCorreo: vi.fn(async (): Promise<ResultadoAdmin> => 'ok'),
    cambiarContrasena: vi.fn(async (): Promise<ResultadoAdmin> => 'ok'),
    ...sobre,
  };
  return api;
}

async function montar(
  api: ReturnType<typeof fakeApi>,
  miCuenta = false,
  rolYo: 'admin' | 'superadmin' = 'superadmin',
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: API_USUARIOS, useValue: api as unknown as ApiUsuarios },
      {
        provide: API_CUENTAS,
        useValue: {
          yo: async () => ({
            nombre: 'Gilberto',
            correo: 'tu@correo.com',
            rol: rolYo,
            partidaEnCurso: true,
          }),
        } as unknown as ApiCuentas,
      },
      { provide: Sesion, useValue: { olvidarTodo: vi.fn() } },
      { provide: ActivatedRoute, useValue: { snapshot: { data: { miCuenta } } } },
    ],
  });
  const navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const f: ComponentFixture<PantallaUsuarios> = TestBed.createComponent(PantallaUsuarios);
  const el = f.nativeElement as HTMLElement;
  const asentar = async () => {
    for (let i = 0; i < 4; i++) {
      f.detectChanges();
      await f.whenStable();
      await vi.advanceTimersByTimeAsync(0);
    }
    f.detectChanges();
  };
  await asentar();
  // Con un modal abierto solo cuentan sus botones (la lista de atrás también tiene chips «ADMIN»).
  const boton = (texto: string | RegExp) => {
    const dentro = el.querySelector('[role=dialog], [role=alertdialog]') ?? el;
    return [...dentro.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      (b.textContent ?? '').match(texto),
    )!;
  };
  const escribir = async (selector: string, valor: string) => {
    const i = el.querySelector<HTMLInputElement>(selector)!;
    i.value = valor;
    i.dispatchEvent(new Event('input'));
    await asentar();
  };
  return { f, el, asentar, boton, escribir, navegar };
}

describe('PantallaUsuarios (Figma 22 · J4)', () => {
  beforeEach(() =>
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] }),
  );
  afterEach(() => vi.useRealTimers());

  it('cargando: mientras llega la lista dice que carga', async () => {
    const api = fakeApi({ listar: () => new Promise(() => undefined) });
    const { el } = await montar(api);
    expect(el.textContent).toContain(T.lista.cargando);
  });

  it('lista las cuentas con su rol, el «(tú)» y el candado del superadmin', async () => {
    const { el } = await montar(fakeApi());
    const filas = [...el.querySelectorAll<HTMLButtonElement>('.fila')];
    expect(filas.length).toBe(4);
    expect(el.querySelector('[data-testid=resumen]')!.textContent).toContain(T.lista.resumen(4));
    expect(filas[0].textContent).toContain('(tú)');
    expect(filas[0].disabled).toBe(false);
    expect(filas[1].textContent).toContain('ADMIN');
    expect(filas[2].textContent).toContain(T.lista.partida);
    expect(filas[3].disabled).toBe(true);
    expect(filas[3].textContent).toContain('SUPERADMIN');
  });

  it('error: avisa y deja reintentar', async () => {
    let falla = true;
    const api = fakeApi({
      listar: async () => (falla ? null : { usuarios: GENTE, total: 4, pagina: 1 }),
    });
    const { el, boton, asentar } = await montar(api);
    expect(el.querySelector('[role=alert]')!.textContent).toContain(T.lista.error);
    falla = false;
    boton(T.lista.reintentar).click();
    await asentar();
    expect(el.querySelectorAll('.fila').length).toBe(4);
  });

  it('sin permiso (la sesión terminó) vuelve a la portada', async () => {
    const { navegar } = await montar(fakeApi({ listar: async () => 'sinPermiso' }));
    expect(navegar).toHaveBeenCalledWith('/');
  });

  it('vacío sin búsqueda: dice que todavía no hay cuentas', async () => {
    const { el } = await montar(
      fakeApi({ listar: async () => ({ usuarios: [], total: 0, pagina: 1 }) }),
    );
    expect(el.querySelector('[data-testid=sin-cuentas]')).toBeTruthy();
  });

  it('buscar (J4b): espera un momento, pide al servidor y, sin resultados, ofrece limpiar', async () => {
    const api = fakeApi();
    const { el, escribir, boton, asentar } = await montar(api);
    await escribir('input[type=search]', 'zzz');
    expect(api.listar).toHaveBeenCalledTimes(1); // todavía no: se espera a que termine de escribir
    await vi.advanceTimersByTimeAsync(400);
    await asentar();
    expect(api.listar).toHaveBeenLastCalledWith('zzz', 1);
    expect(el.querySelector('[data-testid=sin-resultados]')!.textContent).toContain(
      T.lista.sinResultadosDetalle('zzz'),
    );
    expect(el.querySelector('[data-testid=resumen]')!.textContent).toContain(
      T.lista.resumenFiltrado(0, 4),
    );
    boton(T.lista.limpiar).click();
    await asentar();
    expect(el.querySelectorAll('.fila').length).toBe(4);
  });

  it('tocar una cuenta abre el modal de editar; tocar la propia abre Mi cuenta; el superadmin ajeno no abre nada', async () => {
    const { el, asentar } = await montar(fakeApi());
    const filas = [...el.querySelectorAll<HTMLButtonElement>('.fila')];
    filas[3].click();
    await asentar();
    expect(el.querySelector('app-modal-cuenta')).toBeNull();
    filas[1].click();
    await asentar();
    expect(el.querySelector('[role=dialog]')!.textContent).toContain(T.modal.tituloEditar);
  });

  it('Mi cuenta desde su ruta abre el modal solo', async () => {
    const { el } = await montar(fakeApi(), true);
    expect(el.querySelector('[role=dialog]')!.textContent).toContain(T.modal.tituloYo);
  });

  it('dar el rol de admin pide mi contraseña, la manda y refresca la lista', async () => {
    const api = fakeApi();
    const { el, boton, asentar, escribir } = await montar(api);
    el.querySelectorAll<HTMLButtonElement>('.fila')[2].click();
    await asentar();
    boton(T.modal.roles.admin).click();
    await asentar();
    boton(T.modal.guardar).click();
    await asentar();
    expect(api.ponerRol).not.toHaveBeenCalled();
    expect(el.querySelector('[role=alert]')!.textContent).toContain(T.modal.escribeTuContrasena);
    await escribir('app-modal-cuenta input[type=password]', 'Clave12345');
    boton(T.modal.guardar).click();
    await asentar();
    expect(api.ponerRol).toHaveBeenCalledWith('l', 'admin', 'Clave12345');
    expect(api.listar).toHaveBeenCalledTimes(2);
    expect(el.querySelector('[role=dialog]')).toBeNull();
  });

  it('una contraseña equivocada deja el modal abierto con el aviso', async () => {
    const api = fakeApi({ ponerRol: async () => 'contrasena' });
    const { el, boton, asentar, escribir } = await montar(api);
    el.querySelectorAll<HTMLButtonElement>('.fila')[2].click();
    await asentar();
    boton(T.modal.roles.admin).click();
    await escribir('app-modal-cuenta input[type=password]', 'mala');
    boton(T.modal.guardar).click();
    await asentar();
    expect(el.querySelector('[role=dialog]')!.textContent).toContain(T.modal.contrasenaMala);
  });

  it('cambiar el correo manda el código al nuevo y se confirma con 6 números', async () => {
    const api = fakeApi();
    const { el, boton, asentar, escribir } = await montar(api);
    el.querySelectorAll<HTMLButtonElement>('.fila')[2].click();
    await asentar();
    const campos = () => [...el.querySelectorAll<HTMLInputElement>('app-modal-cuenta input')];
    campos()[1].value = 'Luis.Nuevo@correo.com';
    campos()[1].dispatchEvent(new Event('input'));
    await escribir('app-modal-cuenta input[type=password]', 'Clave12345');
    boton(T.modal.guardar).click();
    await asentar();
    await asentar();
    expect(api.pedirCorreo).toHaveBeenCalledWith('l', 'Clave12345', 'luis.nuevo@correo.com');
    expect(el.querySelector('[role=dialog]')!.textContent).toContain('luis.nuevo@correo.com');
    expect(boton(T.codigo.confirmar).disabled).toBe(true);
    await escribir('app-modal-cuenta input', '48 2x159');
    expect(boton(T.codigo.confirmar).disabled).toBe(false);
    boton(T.codigo.confirmar).click();
    await asentar();
    expect(api.confirmarCorreo).toHaveBeenCalledWith('l', 'Clave12345', '482159');
    expect(el.querySelector('[role=dialog]')).toBeNull();
  });

  it('un código malo se avisa y un correo en uso también', async () => {
    const api = fakeApi({
      pedirCorreo: vi
        .fn<() => Promise<ResultadoAdmin>>()
        .mockResolvedValueOnce('enUso')
        .mockResolvedValue('ok'),
      confirmarCorreo: async () => 'codigo',
    });
    const { el, boton, asentar, escribir } = await montar(api);
    el.querySelectorAll<HTMLButtonElement>('.fila')[2].click();
    await asentar();
    const correo = el.querySelectorAll<HTMLInputElement>('app-modal-cuenta input')[1];
    correo.value = 'ana@correo.com';
    correo.dispatchEvent(new Event('input'));
    await escribir('app-modal-cuenta input[type=password]', 'Clave12345');
    boton(T.modal.guardar).click();
    await asentar();
    expect(el.querySelector('[role=alert]')!.textContent).toContain(T.modal.correoEnUso);
    boton(T.modal.guardar).click();
    await asentar();
    await escribir('app-modal-cuenta input', '123456');
    boton(T.codigo.confirmar).click();
    await asentar();
    expect(el.querySelector('[role=alert]')!.textContent).toContain(T.codigo.malo);
  });

  it('eliminar avisa de la partida en curso, pide mi contraseña y refresca', async () => {
    const api = fakeApi();
    const { el, boton, asentar, escribir } = await montar(api);
    el.querySelectorAll<HTMLButtonElement>('.fila')[2].click();
    await asentar();
    boton(T.modal.eliminar).click();
    await asentar();
    expect(el.querySelector('[role=alertdialog]')!.textContent).toContain(
      T.eliminarCuenta.titulo('Luis'),
    );
    expect(el.querySelector('[data-testid=partida-en-curso]')).toBeTruthy();
    boton(T.eliminarCuenta.eliminar).click();
    await asentar();
    expect(api.eliminar).not.toHaveBeenCalled();
    await escribir('app-confirmar-eliminar input', 'Clave12345');
    boton(T.eliminarCuenta.eliminar).click();
    await asentar();
    expect(api.eliminar).toHaveBeenCalledWith('l', 'Clave12345');
    expect(el.querySelector('[role=alertdialog]')).toBeNull();
    expect(api.listar).toHaveBeenCalledTimes(2);
  });

  it('Mi cuenta: cambia nombre y contraseña pidiendo la actual', async () => {
    const api = fakeApi();
    const { el, boton, asentar, escribir } = await montar(api);
    el.querySelectorAll<HTMLButtonElement>('.fila')[0].click();
    await asentar();
    const campos = () => [...el.querySelectorAll<HTMLInputElement>('app-modal-cuenta input')];
    // Orden: contraseña actual, nombre, correo, contraseña nueva.
    campos()[0].value = 'Clave12345';
    campos()[0].dispatchEvent(new Event('input'));
    campos()[1].value = 'Gil';
    campos()[1].dispatchEvent(new Event('input'));
    await escribir('app-modal-cuenta app-campo:nth-of-type(4) input', 'corta');
    boton(T.modal.guardar).click();
    await asentar();
    expect(el.querySelector('[role=alert]')!.textContent).toContain(T.modal.contrasenaNuevaMala);
    expect(api.cambiarNombre).not.toHaveBeenCalled();
    await escribir('app-modal-cuenta app-campo:nth-of-type(4) input', 'Nueva12345');
    boton(T.modal.guardar).click();
    await asentar();
    expect(api.cambiarNombre).toHaveBeenCalledWith(null, 'Gil');
    expect(api.cambiarContrasena).toHaveBeenCalledWith('Clave12345', 'Nueva12345');
  });

  it('sin cambios no manda nada', async () => {
    const api = fakeApi();
    const { el, boton, asentar } = await montar(api);
    el.querySelectorAll<HTMLButtonElement>('.fila')[1].click();
    await asentar();
    boton(T.modal.guardar).click();
    await asentar();
    expect(el.querySelector('[role=alert]')!.textContent).toContain(T.modal.sinCambios);
    expect(api.cambiarNombre).not.toHaveBeenCalled();
  });
  it('Mi cuenta de un admin: «Eliminar mi cuenta» avisa de la partida, pide la contraseña, la manda y vuelve a /entrar con el aviso (K1, K2, K3)', async () => {
    const api = fakeApi();
    const { el, asentar, boton, escribir, navegar } = await montar(api, true, 'admin');
    boton(T.modal.eliminarMia).click();
    await asentar();
    expect(el.querySelector('[role=alertdialog]')!.textContent).toContain(
      T.eliminarCuenta.propia.titulo,
    );
    expect(el.querySelector('[data-testid=partida-en-curso]')!.textContent).toContain(
      T.eliminarCuenta.propia.enPartida,
    );
    await escribir('app-confirmar-eliminar input', 'Clave12345');
    boton(T.eliminarCuenta.propia.eliminar).click();
    await asentar();
    expect(api.eliminar).toHaveBeenCalledWith(null, 'Clave12345');
    expect(navegar).toHaveBeenCalledWith('/entrar', {
      replaceUrl: true,
      state: { aviso: AVISO_CUENTA_ELIMINADA },
    });
  });

  it('el superadmin no ve «Eliminar mi cuenta» en Mi cuenta (R-ADM-27)', async () => {
    const { el } = await montar(fakeApi(), true, 'superadmin');
    expect(el.querySelector('[role=dialog]')!.textContent).not.toContain(T.modal.eliminarMia);
  });
});
