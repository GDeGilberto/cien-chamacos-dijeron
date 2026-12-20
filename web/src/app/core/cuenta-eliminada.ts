import { Router } from '@angular/router';
import { Sesion } from './api-juego';

/** Lo que viaja en el estado de la navegación para que `/entrar` muestre el aviso «Cuenta eliminada» (Figma 22 · K3). */
export const AVISO_CUENTA_ELIMINADA = 'cuentaEliminada';

/**
 * R-ADM-28: la cuenta de esta sesión ya se eliminó. El servidor cerró la sesión; aquí se olvida lo que quedó en este aparato (sala, rol)
 * y se vuelve a «Entrar», una pantalla que no depende de desde dónde se eliminó.
 */
export async function irAEntrarTrasEliminar(router: Router, sesion: Sesion): Promise<void> {
  sesion.olvidarTodo();
  await router.navigateByUrl('/entrar', {
    replaceUrl: true,
    state: { aviso: AVISO_CUENTA_ELIMINADA },
  });
}
