# Hallazgos de las pruebas E2E

Encontrados al correr las pruebas contra el servidor y las pantallas reales. No se corrigieron en `src/` ni `web/`. Cada uno tiene su prueba en `test.fixme`: al arreglarlo basta quitar el `fixme`.

## H-01 (media) Tras el PIN correcto la pantalla del staff no avanza

- **Estado:** corregido (web: `features/pin/pin.ts` navega con `onSameUrlNavigation: 'reload'`); la prueba ya no está en `fixme`.

- **Prueba:** `E2E_NAV_01_al_poner_el_pin_correcto_la_pantalla_pasa_sola_a_la_del_staff` (`e2e/tests/e2e-nav-01-preparacion.spec.ts`).
- **Pasos:** abrir `/staff` sin sesión, teclear 4242.
- **Esperado:** la pantalla pasa sola a "NUEVA PARTIDA".
- **Obtenido:** el servidor responde 204 y pone la cookie, pero la pantalla se queda en el PIN hasta recargar la página (el código navega a la misma URL, que Angular ignora).
- **Archivo probable:** el componente de acceso por PIN del staff en `web/src/app/features/` (la llamada a `navigateByUrl` tras el 204; hace falta `onSameUrlNavigation: 'reload'` o refrescar el estado de sesión).
- **Efecto:** el staff cree que el PIN falló. Las pruebas lo esquivan recargando.

## H-02 (media) El tablero no avisa que el staff elige quién se queda el control

- **Estado:** corregido (web: el tablero lo deduce de la vista (cara a cara sin capitanes ni primero), `staffEligeControl` en `pantallas/cara-a-cara.ts`); la prueba ya no está en `fixme`.

- **Prueba:** `E2E_NAV_04_el_tablero_dice_que_el_staff_elige_quien_se_queda_el_control` (`e2e/tests/e2e-nav-04-otra-vez-y-ciclos.spec.ts`).
- **Pasos:** en el cara a cara, fallar seis ciclos seguidos (tope con pregunta de reemplazo P05 y segundo tope), hasta la fase `EligeControl`.
- **Esperado:** el tablero muestra "EL STAFF ELIGE QUIÉN SE QUEDA EL CONTROL".
- **Obtenido:** el tablero sigue con el cara a cara normal (pregunta visible, "ganen el botón"); el texto solo existe en el simulador del frontend. El servidor no manda aviso en esa fase.
- **Archivo probable:** la vista del tablero para la fase `EligeControl` (`web/src/app/features/tablero/`) y/o el aviso que arma el servidor para esa fase en `src/`.

## H-03 (baja) El letrero "Se deshizo la última acción" no se quita a los 3 s

- **Estado:** corregido (web: `features/tablero/tablero.ts` quita el letrero a los 3 s); la prueba ya no está en `fixme`.

- **Prueba:** `E2E_NAV_12_el_aviso_de_deshacer_desaparece_a_los_3_s_en_el_tablero` (`e2e/tests/e2e-nav-12-deshacer.spec.ts`).
- **Pasos:** revelar una respuesta y tocar DESHACER.
- **Esperado:** (R-DSH-04, docs/03) el aviso dura 3 s y desaparece.
- **Obtenido:** sigue visible en el tablero más de 8 s; la vista conserva `aviso` hasta la siguiente acción. El texto sí es el correcto y no revela la respuesta.
- **Archivo probable:** el componente del tablero que pinta `aviso` (sin temporizador) o el servidor, que no limpia el aviso.

## H-04 (media) El tablero no avisa que el staff lanza la moneda en el sorteo

- **Estado:** corregido (web: `features/tablero/pantallas/cara-a-cara.ts` muestra "SORTEO CON MONEDA" cuando el servidor manda el aviso "¡Volado!"; prueba de componente en `tablero.dom.spec.ts`).
- **Prueba:** `E2E_NAV_11_dos_preguntas_sin_acierto_llevan_al_sorteo_y_la_moneda_da_ganador_sin_tocar_el_marcador` (`e2e/tests/e2e-nav-11-empate-y-desempate.spec.ts`).
- **Pasos:** empate 100 - 100 y fallar los dos 3 ciclos con cada una de las dos preguntas de desempate.
- **Esperado:** el tablero anuncia el sorteo con moneda (`TEXTOS.tablero.sorteo`).
- **Obtenido:** el tablero seguía con el cara a cara normal ("ganen el botón"). "¡Volado" estaba en la lista de avisos que "la pantalla ya cuenta", pero ninguna pantalla lo mostraba.

## Observaciones menores (sin prueba en fixme)

- (Corregido: alto de línea 1.35.) El nombre del equipo en el marcador (`web/src/app/shared/ui/marcador.scss`, `.nombre`) tiene `overflow: hidden` con alto de línea 1.15: el contenido mide 58 px y la caja 51 px a 44 px de fuente. Con mayúsculas no se ve cortado, pero un nombre con acentos (por ejemplo "Á") o minúsculas con cola podría recortarse. La prueba E2E-NAV-21 tolera hasta 10 px.
- (Corregido en las pruebas.) `Tablero.html()` incluía el CSS de la app: la clase `.v-celular` hacía creer que la respuesta "Celular" estaba filtrada. Ahora se quitan `<style>` y `<script>` antes de buscar.
- El ayudante `crearPartida({ multiplicadores })` deja 1 + N rondas (con `[1]` quedan 2). Las pruebas E2E-NAV-11 y 19 lo tienen en cuenta.
