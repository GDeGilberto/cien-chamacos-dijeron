import { nuevoCommandId } from './uuid';

const CLAVE = 'cc_instancia';

/**
 * Identifica ESTE celular ante el servidor (R-SAL-13): el mismo celular que recarga o reconecta entra sin preguntar.
 * Se guarda en el navegador (localStorage) para que sobreviva a cerrar la pestaña. Si el navegador borra sus datos,
 * cuenta como otro celular. Solo letras, números y guiones: viaja en la URL de conexión.
 */
export function instanciaDeEsteCelular(): string {
  try {
    const guardada = localStorage.getItem(CLAVE);
    if (guardada && /^[A-Za-z0-9-]{8,64}$/.test(guardada)) return guardada;
    const nueva = nuevoCommandId();
    localStorage.setItem(CLAVE, nueva);
    return nueva;
  } catch {
    // Sin almacenamiento (modo privado estricto): uno por carga de página.
    return (sinAlmacenamiento ??= nuevoCommandId());
  }
}

let sinAlmacenamiento: string | undefined;
