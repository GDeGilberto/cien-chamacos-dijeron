import { effect, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Sesion } from './api-juego';
import { ConexionJuego } from './conexion-juego';

/**
 * Si `Unirse` responde NoPermitido (la cookie venció o el servidor reinició con otro PIN), se olvida la sesión
 * y se vuelve a la pantalla del PIN. Llamar en el constructor de la pantalla de staff o presentador.
 */
export function vigilarPermiso(rol: 'Staff' | 'Presentador') {
  const conexion = inject(ConexionJuego);
  const sesion = inject(Sesion);
  const router = inject(Router);
  effect(() => {
    if (!conexion.sinPermiso()) return;
    sesion.olvidar(rol);
    const ruta = rol === 'Staff' ? '/staff' : '/presentador';
    // Misma URL: se pasa por "/" para que el canMatch vuelva a decidir (ahora sin sesión: PIN).
    void router.navigateByUrl('/', { skipLocationChange: true }).then(() => router.navigateByUrl(ruta));
  });
}
