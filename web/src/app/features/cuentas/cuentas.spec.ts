import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { API_CUENTAS, ApiCuentas, FlujoDeCuenta, ResultadoCuenta } from '../../core/api-cuentas';
import { Sesion } from '../../core/api-juego';
import { VERSION_DE_TERMINOS } from '../../core/legal';
import { TEXTOS } from '../../core/textos';
import { PantallaConfirmarCuenta } from './confirmar';
import { PantallaCrearCuenta } from './crear';
import { PantallaEntrarCuenta } from './entrar';
import { PantallaCuentaLista } from './lista';
import { PantallaNuevaContrasena } from './nueva';
import { PantallaRecuperarCuenta } from './recuperar';
import { PantallaCambiarTemporal } from './temporal';

const T = TEXTOS.cuentas;

/** Una API de cuentas de mentiras que anota cada llamada y contesta lo que le digan. */
function api(respuestas: Partial<Record<keyof ApiCuentas, ResultadoCuenta>> = {}, correo = true) {
  const llamadas: [string, ...unknown[]][] = [];
  const contesta =
    (nombre: keyof ApiCuentas) =>
    async (...args: unknown[]) => {
      llamadas.push([nombre, ...args]);
      return respuestas[nombre] ?? 'ok';
    };
  const falsa = {
    proveedores: async () => ({ correo, google: false }),
    registrar: contesta('registrar'),
    reenviar: contesta('reenviar'),
    confirmar: contesta('confirmar'),
    entrar: contesta('entrar'),
    olvide: contesta('olvide'),
    restablecer: contesta('restablecer'),
    cambiarTemporal: contesta('cambiarTemporal'),
  } as unknown as ApiCuentas;
  return { falsa, llamadas };
}

async function montar<C>(
  pantalla: Type<C>,
  falsa: ApiCuentas,
  correoPrevio = '',
  temporalPrevia = '',
) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: API_CUENTAS, useValue: falsa }],
  });
  TestBed.inject(FlujoDeCuenta).correo = correoPrevio;
  TestBed.inject(FlujoDeCuenta).temporal = temporalPrevia;
  const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const f: ComponentFixture<C> = TestBed.createComponent(pantalla);
  f.detectChanges();
  await f.whenStable();
  f.detectChanges();
  const el = f.nativeElement as HTMLElement;
  const escribir = (indice: number, texto: string) => {
    const campo = el.querySelectorAll<HTMLInputElement>('input')[indice];
    campo.value = texto;
    campo.dispatchEvent(new Event('input'));
  };
  const tocar = async (texto: string | RegExp) => {
    const boton = [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      (b.textContent ?? '').match(texto),
    );
    boton!.click();
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
  };
  const marcar = () => {
    el.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
    f.detectChanges();
  };
  return { f, el, navegar, escribir, tocar, marcar };
}

describe('Cuentas · entrar (A2 / G1)', () => {
  it('con el correo y la contraseña entra y sigue a /organizar', async () => {
    const { falsa, llamadas } = api();
    const { escribir, tocar, navegar } = await montar(PantallaEntrarCuenta, falsa);
    escribir(0, '  ana@correo.com ');
    escribir(1, 'Secreto123');
    await tocar(T.entrar.entrar);
    expect(llamadas).toContainEqual(['entrar', 'ana@correo.com', 'Secreto123']);
    expect(navegar).toHaveBeenCalledWith(['/organizar'], { replaceUrl: true });
  });

  it('si no coinciden avisa y no avanza (G1)', async () => {
    const { falsa } = api({ entrar: 'incorrecto' });
    const { el, escribir, tocar, navegar } = await montar(PantallaEntrarCuenta, falsa);
    escribir(0, 'ana@correo.com');
    escribir(1, 'mala');
    await tocar(T.entrar.entrar);
    expect(el.querySelector('[role=alert]')?.textContent).toContain(T.entrar.noCoincide);
    expect(el.querySelectorAll('input[aria-invalid=true]').length).toBe(2);
    expect(navegar).not.toHaveBeenCalledWith(['/organizar'], expect.anything());
  });

  it('con la contraseña temporal del superadmin sigue a cambiarla, sin sesión todavía (R-ADM-02)', async () => {
    const { falsa } = api({ entrar: 'debeCambiar' });
    const { escribir, tocar, navegar } = await montar(PantallaEntrarCuenta, falsa);
    escribir(0, 'dueno@correo.com');
    escribir(1, 'Xk7Pq92Lm4Zr');
    await tocar(T.entrar.entrar);
    expect(navegar).toHaveBeenCalledWith(['/cuenta/temporal'], { replaceUrl: true });
    expect(navegar).not.toHaveBeenCalledWith(['/organizar'], expect.anything());
    const flujo = TestBed.inject(FlujoDeCuenta);
    expect(flujo.correo).toBe('dueno@correo.com');
    expect(flujo.temporal).toBe('Xk7Pq92Lm4Zr');
  });

  it('K3: tras eliminar la cuenta sale el aviso «Cuenta eliminada» y se quita solo a los 4 segundos', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      history.replaceState({ aviso: 'cuentaEliminada' }, '');
      const { el, f } = await montar(PantallaEntrarCuenta, api().falsa);
      expect(el.querySelector('app-toast')?.textContent).toContain(T.entrar.cuentaEliminada);
      await vi.advanceTimersByTimeAsync(4001);
      f.detectChanges();
      expect(el.querySelector('app-toast')).toBeNull();
    } finally {
      history.replaceState(null, '');
      vi.useRealTimers();
    }
  });

  it('sin ese estado no sale ningún aviso', async () => {
    history.replaceState(null, '');
    const { el } = await montar(PantallaEntrarCuenta, api().falsa);
    expect(el.querySelector('app-toast')).toBeNull();
  });

  it('con demasiados intentos lo dice', async () => {
    const { falsa } = api({ entrar: 'bloqueado' });
    const { el, escribir, tocar } = await montar(PantallaEntrarCuenta, falsa);
    escribir(0, 'ana@correo.com');
    escribir(1, 'x');
    await tocar(T.entrar.entrar);
    expect(el.querySelector('[role=alert]')?.textContent).toContain(T.bloqueado);
  });

  it('el botón de Google solo sale si el servidor lo tiene, y trae su icono', async () => {
    const sin = await montar(PantallaEntrarCuenta, api().falsa);
    expect(sin.el.querySelector('.con-google')).toBeNull();
    TestBed.resetTestingModule();
    const con = api();
    (con.falsa as { proveedores: ApiCuentas['proveedores'] }).proveedores = async () => ({
      correo: true,
      google: true,
    });
    const { el } = await montar(PantallaEntrarCuenta, con.falsa);
    expect(el.querySelector('.con-google')?.textContent).toContain(T.entrar.google);
    expect(el.querySelector('.con-google img')?.getAttribute('src')).toContain('google.svg');
  });

  it('sin cuentas en el servidor vuelve a la portada', async () => {
    const { falsa } = api({}, false);
    const { navegar } = await montar(PantallaEntrarCuenta, falsa);
    expect(navegar).toHaveBeenCalledWith(['/'], { replaceUrl: true });
  });

  it('retoma el correo que se había escrito y no manda nada si faltan datos', async () => {
    const { falsa, llamadas } = api();
    const { el, tocar } = await montar(PantallaEntrarCuenta, falsa, 'ana@correo.com');
    expect(el.querySelector<HTMLInputElement>('input')!.value).toBe('ana@correo.com');
    await tocar(T.entrar.entrar);
    expect(llamadas.some(([n]) => n === 'entrar')).toBe(false);
    expect(el.querySelector('[role=alert]')).not.toBeNull();
  });
});

describe('Cuentas · crear (F1)', () => {
  it('crea la cuenta y pasa a confirmar el correo', async () => {
    const { falsa, llamadas } = api();
    const { escribir, tocar, navegar, f, marcar } = await montar(PantallaCrearCuenta, falsa);
    escribir(0, ' Ana ');
    escribir(1, 'ana@correo.com');
    escribir(2, 'Secreto123');
    marcar();
    await tocar(T.crear.boton);
    expect(llamadas).toContainEqual([
      'registrar',
      'Ana',
      'ana@correo.com',
      'Secreto123',
      VERSION_DE_TERMINOS,
    ]);
    expect(TestBed.inject(FlujoDeCuenta).correo).toBe('ana@correo.com');
    expect(navegar).toHaveBeenCalledWith(['/cuenta/confirmar']);
    expect(f.componentInstance).toBeTruthy();
  });

  it('con una contraseña de menos de 8 no llama al servidor', async () => {
    const { falsa, llamadas } = api();
    const { el, escribir, tocar } = await montar(PantallaCrearCuenta, falsa);
    escribir(0, 'Ana');
    escribir(1, 'ana@correo.com');
    escribir(2, 'Corta1');
    await tocar(T.crear.boton);
    expect(llamadas).toEqual([]);
    expect(el.querySelector('#error-crear')?.textContent).toContain(T.crear.invalido);
  });

  it('muestra qué le falta a la contraseña mientras se escribe y lo marca al cumplirlo', async () => {
    const { falsa, llamadas } = api();
    const { el, f, escribir, tocar } = await montar(PantallaCrearCuenta, falsa);
    const renglones = () =>
      [...el.querySelectorAll('app-reglas-contrasena li')].map((li) =>
        li.classList.contains('cumple'),
      );

    expect(renglones()).toEqual([false, false, false]);
    escribir(2, 'secreto');
    f.detectChanges();
    expect(renglones()).toEqual([false, false, false]);
    escribir(2, 'Secreto1');
    f.detectChanges();
    expect(renglones()).toEqual([true, true, true]);

    escribir(2, 'secreto123');
    f.detectChanges();
    expect(renglones()).toEqual([true, false, true]);
    escribir(0, 'Ana');
    escribir(1, 'ana@correo.com');
    await tocar(T.crear.boton);
    expect(llamadas).toEqual([]);
  });

  it('si el servidor dice que no sirven los datos, lo muestra', async () => {
    const { falsa } = api({ registrar: 'invalido' });
    const { el, escribir, tocar, navegar, marcar } = await montar(PantallaCrearCuenta, falsa);
    escribir(0, 'Ana');
    escribir(1, 'ana@correo.com');
    escribir(2, 'Secreto123');
    marcar();
    await tocar(T.crear.boton);
    expect(el.querySelector('[role=alert]')?.textContent).toContain(T.crear.invalido);
    expect(navegar).not.toHaveBeenCalled();
  });

  it('sin marcar la casilla de términos no llama al servidor, lo dice junto a la casilla y le da el foco', async () => {
    const { falsa, llamadas } = api();
    const { el, escribir, tocar, marcar, f } = await montar(PantallaCrearCuenta, falsa);
    escribir(0, 'Ana');
    escribir(1, 'ana@correo.com');
    escribir(2, 'Secreto123');
    await tocar(T.crear.boton);
    const casilla = el.querySelector<HTMLInputElement>('input[type=checkbox]')!;
    expect(llamadas).toEqual([]);
    expect(el.querySelector('#error-terminos')?.textContent).toContain(T.crear.terminos.falta);
    expect(casilla.getAttribute('aria-invalid')).toBe('true');
    expect(casilla.getAttribute('aria-describedby')).toBe('error-terminos');
    expect(document.activeElement).toBe(casilla);
    marcar();
    expect(el.querySelector('#error-terminos')).toBeNull();
    expect(f.componentInstance).toBeTruthy();
  });

  it('los enlaces abren la hoja con el texto, sin marcar la casilla ni perder lo escrito, y al cerrarla vuelve el foco al enlace', async () => {
    const { el, escribir, tocar, f } = await montar(PantallaCrearCuenta, api().falsa);
    escribir(0, 'Ana');
    const enlace = [...el.querySelectorAll<HTMLButtonElement>('.lnk')].find(
      (b) => b.textContent === T.crear.terminos.terminos,
    )!;
    enlace.focus();
    enlace.click();
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
    expect(el.querySelector('[role=dialog]')?.textContent).toContain(
      T.crear.terminos.tituloTerminos,
    );
    expect(el.querySelector<HTMLInputElement>('input[type=checkbox]')!.checked).toBe(false);
    await tocar(T.crear.terminos.entendido);
    expect(el.querySelector('[role=dialog]')).toBeNull();
    expect(document.activeElement).toBe(enlace);
    expect(el.querySelectorAll<HTMLInputElement>('input')[0].value).toBe('Ana');
  });
});

describe('Cuentas · ver la contraseña', () => {
  it('el ojo muestra y vuelve a ocultar lo que se escribe, y avisa su estado', async () => {
    const { el, f } = await montar(PantallaEntrarCuenta, api().falsa);
    const clave = el.querySelectorAll<HTMLInputElement>('input')[1];
    const ojo = el.querySelector<HTMLButtonElement>('.ojo')!;

    expect(clave.type).toBe('password');
    expect(ojo.getAttribute('aria-label')).toBe(T.verContrasena);
    expect(ojo.getAttribute('aria-pressed')).toBe('false');

    ojo.click();
    f.detectChanges();
    expect(clave.type).toBe('text');
    expect(ojo.getAttribute('aria-label')).toBe(T.ocultarContrasena);
    expect(ojo.getAttribute('aria-pressed')).toBe('true');

    ojo.click();
    f.detectChanges();
    expect(clave.type).toBe('password');
  });

  it('solo las contraseñas tienen ojo: el correo no', async () => {
    const { el } = await montar(PantallaEntrarCuenta, api().falsa);
    expect(el.querySelectorAll('.ojo').length).toBe(1);
  });
});

describe('Cuentas · confirmar (F2)', () => {
  it('sin correo en el flujo empieza otra vez por crear la cuenta', async () => {
    const { falsa } = api();
    const { navegar } = await montar(PantallaConfirmarCuenta, falsa, '');
    expect(navegar).toHaveBeenCalledWith(['/cuenta/crear'], { replaceUrl: true });
  });

  it('muestra el correo, deja solo números y con 6 confirma y entra', async () => {
    const { falsa, llamadas } = api();
    const { el, escribir, tocar, navegar } = await montar(
      PantallaConfirmarCuenta,
      falsa,
      'ana@correo.com',
    );
    expect(el.textContent).toContain('ana@correo.com');
    escribir(0, '48a2-01 7999');
    expect(el.querySelector<HTMLInputElement>('input')!.value).toBe('482017');
    await tocar(T.confirmar.boton);
    expect(llamadas).toContainEqual(['confirmar', 'ana@correo.com', '482017']);
    expect(navegar).toHaveBeenCalledWith(['/organizar'], { replaceUrl: true });
  });

  it('con el sexto número confirma solo, sin tocar el botón', async () => {
    const { falsa, llamadas } = api();
    const { escribir, navegar } = await montar(PantallaConfirmarCuenta, falsa, 'ana@correo.com');
    escribir(0, '48201');
    await Promise.resolve();
    expect(llamadas).toEqual([]);
    escribir(0, '482017');
    await vi.waitFor(() =>
      expect(llamadas).toContainEqual(['confirmar', 'ana@correo.com', '482017']),
    );
    await vi.waitFor(() =>
      expect(navegar).toHaveBeenCalledWith(['/organizar'], { replaceUrl: true }),
    );
  });

  it('un código malo avisa', async () => {
    const { falsa } = api({ confirmar: 'incorrecto' });
    const { el, escribir, tocar, navegar } = await montar(
      PantallaConfirmarCuenta,
      falsa,
      'ana@correo.com',
    );
    escribir(0, '111111');
    await tocar(T.confirmar.boton);
    expect(el.querySelector('[role=alert]')?.textContent).toContain(T.confirmar.incorrecto);
    expect(navegar).not.toHaveBeenCalledWith(['/organizar'], expect.anything());
  });

  it('«Mandar otro código» lo pide y avisa que salió', async () => {
    const { falsa, llamadas } = api();
    const { el, tocar } = await montar(PantallaConfirmarCuenta, falsa, 'ana@correo.com');
    await tocar(T.confirmar.otro);
    expect(llamadas).toContainEqual(['reenviar', 'ana@correo.com']);
    expect(el.textContent).toContain(T.confirmar.otroEnviado);
  });
});

describe('Cuentas · recuperar (G2) y nueva contraseña (G3)', () => {
  it('pide el código y sigue a la contraseña nueva', async () => {
    const { falsa, llamadas } = api();
    const { escribir, tocar, navegar } = await montar(PantallaRecuperarCuenta, falsa);
    escribir(0, 'ana@correo.com');
    await tocar(T.recuperar.boton);
    expect(llamadas).toContainEqual(['olvide', 'ana@correo.com']);
    expect(TestBed.inject(FlujoDeCuenta).correo).toBe('ana@correo.com');
    expect(navegar).toHaveBeenCalledWith(['/cuenta/nueva']);
  });

  it('con una contraseña nueva guarda y entra con ella', async () => {
    const { falsa, llamadas } = api();
    const { escribir, tocar, navegar } = await montar(
      PantallaNuevaContrasena,
      falsa,
      'ana@correo.com',
    );
    escribir(0, '730529');
    escribir(1, 'NuevaClave1');
    await tocar(T.nueva.boton);
    expect(llamadas).toEqual([
      ['restablecer', 'ana@correo.com', '730529', 'NuevaClave1'],
      ['entrar', 'ana@correo.com', 'NuevaClave1'],
    ]);
    expect(navegar).toHaveBeenCalledWith(['/organizar'], { replaceUrl: true });
  });

  it('si el código no sirve no cambia nada ni entra', async () => {
    const { falsa, llamadas } = api({ restablecer: 'incorrecto' });
    const { el, escribir, tocar } = await montar(PantallaNuevaContrasena, falsa, 'ana@correo.com');
    escribir(0, '000000');
    escribir(1, 'NuevaClave1');
    await tocar(T.nueva.boton);
    expect(llamadas.map(([n]) => n)).toEqual(['restablecer']);
    expect(el.querySelector('[role=alert]')?.textContent).toContain(T.nueva.incorrecto);
  });

  it('si guardó pero no pudo abrir la sesión, manda a entrar', async () => {
    const { falsa } = api({ entrar: 'error' });
    const { escribir, tocar, navegar } = await montar(
      PantallaNuevaContrasena,
      falsa,
      'ana@correo.com',
    );
    escribir(0, '730529');
    escribir(1, 'NuevaClave1');
    await tocar(T.nueva.boton);
    expect(navegar).toHaveBeenCalledWith(['/entrar'], { replaceUrl: true });
  });

  it('sin correo en el flujo vuelve a recuperar', async () => {
    const { falsa } = api();
    const { navegar } = await montar(PantallaNuevaContrasena, falsa, '');
    expect(navegar).toHaveBeenCalledWith(['/cuenta/recuperar'], { replaceUrl: true });
  });
});

describe('Cuentas · /organizar (abre la sala y sigue al árbitro)', () => {
  async function abrir(resultado: ResultadoCuenta) {
    const entrarComoDueno = vi.fn(async () => resultado);
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: Sesion, useValue: { entrarComoDueno } }],
    });
    const navegarUrl = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const f = TestBed.createComponent(PantallaCuentaLista);
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
    return { f, el: f.nativeElement as HTMLElement, navegarUrl, navegar, entrarComoDueno };
  }

  it('con la cuenta vigente abre la sala y lleva a las pantallas del árbitro', async () => {
    const { navegarUrl } = await abrir('ok');
    expect(navegarUrl).toHaveBeenCalledWith('/staff', {
      replaceUrl: true,
      onSameUrlNavigation: 'reload',
    });
  });

  it('si la sesión de la cuenta ya no vale, vuelve a entrar', async () => {
    const { navegar, navegarUrl } = await abrir('incorrecto');
    expect(navegar).toHaveBeenCalledWith(['/entrar'], { replaceUrl: true });
    expect(navegarUrl).not.toHaveBeenCalled();
  });

  it('si no hay respuesta avisa y deja intentar otra vez', async () => {
    const { el, tocarReintento } = await abrir('error').then((r) => ({
      ...r,
      tocarReintento: () =>
        [...r.el.querySelectorAll('button')].find((b) =>
          b.textContent?.includes(T.lista.reintentar),
        ),
    }));
    expect(el.querySelector('[role=alert]')?.textContent).toContain(T.sinRespuesta);
    expect(tocarReintento()).toBeTruthy();
  });
});

describe('Cuentas · cambiar la contraseña temporal (Figma 22 · J2, R-ADM-02)', () => {
  const TEMPORAL = 'Xk7Pq92Lm4Zr';

  it('guarda la contraseña propia con la temporal que acertó y sigue a /organizar', async () => {
    const { falsa, llamadas } = api();
    const { escribir, tocar, navegar } = await montar(
      PantallaCambiarTemporal,
      falsa,
      'dueno@correo.com',
      TEMPORAL,
    );
    escribir(0, 'MiClave2027');
    escribir(1, 'MiClave2027');
    await tocar(T.temporal.boton);
    expect(llamadas).toEqual([['cambiarTemporal', 'dueno@correo.com', TEMPORAL, 'MiClave2027']]);
    expect(navegar).toHaveBeenCalledWith(['/organizar'], { replaceUrl: true });
    expect(TestBed.inject(FlujoDeCuenta).temporal).toBe('');
  });

  it('si las dos contraseñas no son iguales avisa y no llama al servidor', async () => {
    const { falsa, llamadas } = api();
    const { el, escribir, tocar } = await montar(
      PantallaCambiarTemporal,
      falsa,
      'dueno@correo.com',
      TEMPORAL,
    );
    escribir(0, 'MiClave2027');
    escribir(1, 'MiClave2028');
    await tocar(T.temporal.boton);
    expect(llamadas).toEqual([]);
    expect(el.querySelector('[role=alert]')?.textContent).toContain(T.temporal.noIguales);
  });

  it('una contraseña que no cumple o que es la temporal no se manda', async () => {
    const { falsa, llamadas } = api();
    const { el, escribir, tocar } = await montar(
      PantallaCambiarTemporal,
      falsa,
      'dueno@correo.com',
      TEMPORAL,
    );
    escribir(0, 'corta');
    escribir(1, 'corta');
    await tocar(T.temporal.boton);
    escribir(0, TEMPORAL);
    escribir(1, TEMPORAL);
    await tocar(T.temporal.boton);
    expect(llamadas).toEqual([]);
    expect(el.querySelector('[role=alert]')?.textContent).toContain(T.temporal.noSirve);
  });

  it('si el servidor no la acepta (venció) lo dice y no entra', async () => {
    const { falsa } = api({ cambiarTemporal: 'invalido' });
    const { el, escribir, tocar, navegar } = await montar(
      PantallaCambiarTemporal,
      falsa,
      'dueno@correo.com',
      TEMPORAL,
    );
    escribir(0, 'MiClave2027');
    escribir(1, 'MiClave2027');
    await tocar(T.temporal.boton);
    expect(el.querySelector('[role=alert]')?.textContent).toContain(T.temporal.noSirve);
    expect(navegar).not.toHaveBeenCalledWith(['/organizar'], expect.anything());
  });

  it('sin la temporal en memoria (se recargó) vuelve a entrar', async () => {
    const { navegar } = await montar(PantallaCambiarTemporal, api().falsa, 'dueno@correo.com', '');
    expect(navegar).toHaveBeenCalledWith(['/entrar'], { replaceUrl: true });
  });

  it('SALIR olvida la temporal y vuelve a la portada', async () => {
    const { tocar, navegar } = await montar(
      PantallaCambiarTemporal,
      api().falsa,
      'dueno@correo.com',
      TEMPORAL,
    );
    await tocar(T.temporal.salir);
    expect(navegar).toHaveBeenCalledWith(['/'], { replaceUrl: true });
    expect(TestBed.inject(FlujoDeCuenta).temporal).toBe('');
  });
});
