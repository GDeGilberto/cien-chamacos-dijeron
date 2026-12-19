/**
 * R-ADM-22: el admin ya confirmó «Tomar el control» en Sesiones activas. Al abrir la pantalla del árbitro (o del presentador) la conexión
 * debe tomar el rol sin volver a preguntar. Se guarda en la pestaña y caduca a los 60 s: así un aviso viejo no toma nada después.
 */
const CLAVE = 'cc_toma_pendiente';
const VIGENCIA_MS = 60_000;

export type RolDeToma = 'Staff' | 'Presentador';

export function marcarTomaPendiente(rol: RolDeToma, ahora = Date.now()): void {
  try {
    sessionStorage.setItem(CLAVE, JSON.stringify({ rol, hasta: ahora + VIGENCIA_MS }));
  } catch {
    /* sin almacenamiento: el admin confirma otra vez en la pantalla del rol */
  }
}

/** Devuelve si había una toma pendiente de ese rol y vigente; la borra siempre que la mira. */
export function consumirTomaPendiente(rol: RolDeToma, ahora = Date.now()): boolean {
  try {
    const crudo = sessionStorage.getItem(CLAVE);
    if (!crudo) return false;
    sessionStorage.removeItem(CLAVE);
    const p = JSON.parse(crudo) as { rol?: string; hasta?: number };
    return p.rol === rol && typeof p.hasta === 'number' && p.hasta > ahora;
  } catch {
    return false;
  }
}

/**
 * R-ADM-22: el servidor ya cambió la cookie por una de esa sala. Esta pestaña pasa a ser árbitro (o presentador) de una sala AJENA:
 * entra por la puerta de «sesión de sala» (no puede invitar) y deja la toma pendiente para que la conexión tome el rol sin preguntar.
 * Mismas claves que `Sesion` (api-juego.ts); no se inyecta `Sesion` para no depender de la API del juego.
 */
export function entrarComoAdminEnSala(rol: RolDeToma): void {
  try {
    for (const k of ['cc_tablero', 'cc_sesion_Staff', 'cc_sesion_Presentador', 'cc_sesion_dueno', 'cc_sesion_pantalla']) sessionStorage.removeItem(k);
    sessionStorage.setItem(`cc_sesion_${rol}`, '1');
    sessionStorage.setItem('cc_sesion_sala', '1');
  } catch {
    /* sin almacenamiento: la pantalla del rol pedirá entrar */
  }
  marcarTomaPendiente(rol);
}
