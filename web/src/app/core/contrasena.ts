import { TEXTOS } from './textos';

/** La regla de las contraseñas nuevas (ADR 0018). El servidor exige la misma: aquí solo se avisa antes de mandarla. */
export const REGLAS_DE_CONTRASENA: readonly { id: string; texto: string; cumple: (contrasena: string) => boolean }[] = [
  { id: 'minimo', texto: TEXTOS.cuentas.reglas.minimo, cumple: (c) => c.length >= 8 },
  { id: 'mayuscula', texto: TEXTOS.cuentas.reglas.mayuscula, cumple: (c) => /\p{Lu}/u.test(c) },
  { id: 'numero', texto: TEXTOS.cuentas.reglas.numero, cumple: (c) => /\d/.test(c) },
];

export const contrasenaValida = (contrasena: string) => REGLAS_DE_CONTRASENA.every((r) => r.cumple(contrasena));
