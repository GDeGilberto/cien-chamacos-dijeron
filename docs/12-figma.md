# 12. Figma: mapa de pantallas

Archivo de diseño: <https://www.figma.com/design/4o64VhKvbDRY2zT4sljuxi> (cuenta de Hotmail, equipo IYW).

- **Versión del Figma:** 0.27 (beta en desarrollo). El historial de versiones está en `00 Portada y notas → Historial`; además el archivo guarda versiones con nombre en su historial de Figma (la primera, «Antes de la refactor del 20 dic»).
- **Fecha de sincronización:** 20 de diciembre de 2026, contra `develop`. Las secciones 1 a 8 de cada página se sincronizaron el 6 de dic contra `main`; las que dicen «aprobado» (9 en adelante) ya están programadas en `develop`.
- **Regla:** Figma manda en cómo se ve; `docs/03-reglas-del-juego.md` manda en cómo funciona. Si no coinciden, gana la regla y se abre un issue "desync".

Los marcos nuevos o cambiados llevan al lado una nota visible: `NUEVO vX.XX` o `CAMBIO vX.XX`. Los marcos reemplazados no se borran: están en la página `99 Archivo`, en la sección `v0.9 · Frames reemplazados por la v0.10` (los de la 0.10) y en `Reemplazadas por versiones aprobadas (v0.12 a v0.20)` (los de después, marcados con «(reemplazada)»).

**Componentes.** Viven en `02 Componentes` con nombre `Grupo/Nombre` (`Tablero/`, `Staff/`, `Presentador/`, `Interacción/`, `Marca/`, `Avatar/`) y cada uno trae su archivo de código en la descripción. Las variables de Figma traen su sintaxis de código web (`var(--…)`) para ver en Dev Mode con qué variable CSS se corresponden.

**Instancias.** Las pantallas de `03 Tablero` usan instancias de los componentes (casilla con `Estado` = Revelada, Oculta, Apagada o No salió y `Tamaño` = Normal o Compacta; tarjeta de equipo; `Contador de X` = Una o Tres; pregunta, banco, foquitos y mascota). Si cambias el componente, cambian las pantallas. En `04 Staff` y `05 Presentador` las copias sueltas son diseños distintos a los componentes del mismo nombre, así que siguen como marcos. Los 7 degradados de `--efecto-*` son estilos de color `Degradado/…` (el fondo radial del tablero no tiene estilo).

## Tablero (página `03 Tablero`, proyector 1920 × 1080)

| Pantalla en código | Marco de Figma | v0.10 |
| --- | --- | --- |
| `tablero/pantallas/cara-a-cara.ts` | P-TAB-08 a P-TAB-13 | CAMBIO: sin el texto «N RESPUESTAS EN EL TABLERO»; el equipo que no tiene el botón o el control se ve atenuado en gris |
| `tablero/pantallas/cara-a-cara.ts` (rival contesta) | P-TAB-11 | CAMBIO: letrero «RESPONDE ROSA · 0:04» |
| `tablero/pantallas/robo.ts` y `rejilla-respuestas.ts` | P-TAB-17 `60:511` | CAMBIO: caja de pregunta unificada y rejilla de casillas |
| `tablero/pantallas/fin-ronda.ts` y `casilla.ts` | P-TAB-18 `60:974` | CAMBIO: reparto automático, casillas apagadas sin etiqueta (v0.12 `131:198`), marcador con EN CONTROL / EN ESPERA |
| `tablero/pantallas/fallo.ts` (robo fallado) | P-TAB-30 `116:300` | NUEVO: velo de X grande «¡ROBO FALLADO!» |
| `tablero/pantallas/fallo.ts` (no está) | P-TAB-31 `116:323` | NUEVO: velo de X grande «¡NO ESTÁ!» |
| `shared/ui/activar-sonido.ts` (Activar sonido) | P-TAB-32 `124:1116`, v0.20 `228:604` (A) | CAMBIO v0.20 (D-51): botón grande «ACTIVAR SONIDO» centrado y con pulso sobre la escena atenuada; reaparece si el audio se suspende |
| `shared/ui/letrero-reconectando.ts` | v0.20 `228:604` (B) | NUEVO v0.20 (D-51): letrero central «RECONECTANDO…» tras 3 s sin conexión; antes, solo la píldora de la esquina |
| `shared/ui/control-sonido.ts` (control activo) | P-TAB-33 `124:1236`, v0.20 `228:604` (C) | NUEVO v0.11: silencio, música y volumen junto a EN VIVO. CAMBIO v0.20 (D-51): fila de música y fila de efectos con su barra cada una, y la píldora «⚠ La canción no suena · reintentando» |
| `espera.ts`, `presentacion.ts`, `reglas.ts`, `inicio-ronda.ts`, `ronda.ts`, `empate.ts`, `ganador.ts`, `pausa.ts` | P-TAB-01 a 07, 14 a 16, 19, 20, 25 a 29 | Sin cambios (no se revisaron a fondo en la 0.10) |

## Staff (página `04 Staff`, celular 390 px)

| Pantalla en código | Marco de Figma | v0.10 |
| --- | --- | --- |
| `staff/crear-partida.ts` | P-STF-02 `60:2627` | CAMBIO: integrantes opcionales por equipo y enlace «Preguntas →» |
| `staff/cara-staff.ts` (¿quién fue primero?) | P-STF-03 `60:2191`, P-STF-06 `80:26` | CAMBIO: tarjetas de equipo y pregunta visible. D-45: la pregunta va grande y protagonista, sin la línea «RESPUESTA #1 (SOLO TÚ LA VES)»; el ojo con etiqueta («No se ve en el tablero» / «Visible en el tablero») la muestra en el tablero |
| `staff/cara-staff.ts` (responde) | P-STF-04 `66:83` | CAMBIO: pregunta visible y tarjeta «AHORA CONTESTA». D-45: pregunta grande y ojo con etiqueta |
| `staff/staff.ts` (diálogo de 5 s) | P-STF-05 `77:329` | CAMBIO: aviso de 5 s como diálogo |
| `staff/ronda-staff.ts` | P-STF-08 `60:2103`, P-STF-09 `60:2411`, P-STF-10 `66:342` | CAMBIO: tarjetas de equipo (TURNO / ESPERA) y aviso temporal |
| `staff/ronda-staff.ts` (robo) | P-STF-11 `60:2234` | CAMBIO: tarjetas de equipo, ACIERTO / FALLO |
| `staff/fin-ronda-staff.ts` | P-STF-12 `60:2316` | CAMBIO: reparto automático, LO QUE FALTÓ, MOSTRAR / MOSTRAR TODAS, SIGUIENTE deshabilitado |
| `staff/hoja-acciones.ts` | P-STF-20 `60:2357` | CAMBIO: modo manual activado |
| `staff/hoja-acciones.ts` (sonido) | P-STF-20 con sonido `124:853` | NUEVO v0.11: silencio, música y volumen del tablero en Más acciones (el v0.10 `60:2357` queda como referencia). CAMBIO v0.20 `228:1018` (D-51): barras separadas «Volumen de la música» y «Volumen de los efectos», y estado del tablero («Tablero conectado» / «Sonido activo» en verde; «Tablero sin conexión» / «Sonido sin activar en la PC» en rojo) |
| `staff/preguntas*` (orden y revolver) | P-STF-31 a 35 `124:69`, `124:198`, `124:333`, `124:400`, `124:538`; Nueva partida con aleatorio `124:739` y `124:793` | v0.11: asa de arrastre, subir y bajar, REVOLVER y orden aleatorio por partida. Aprobado y programado |
| `staff/ronda-staff.ts` (modo manual) | P-STF-31 `119:221` | NUEVO: etiqueta Manual, sin «Ya repitió la pregunta» |
| `preguntas/preguntas.ts` | P-STF-26 `120:70`, P-STF-27 `120:113` | NUEVO: lista, buscador, filtro, aviso de menos de 8 |
| `preguntas/editor-pregunta.ts` | P-STF-28 `120:146`, P-STF-30 `120:245` | NUEVO: editor de 3 a 8 respuestas; eliminar con mantener pulsado |
| `preguntas/importar-preguntas.ts` | P-STF-29 `120:213` | NUEVO: importar CSV con vista previa |
| `pin/pin.ts`, `final-staff.ts` y el resto | P-STF-01, 07, 13 a 19, 21 a 25 | Sin cambios |

## Entrada, salidas y salas (página `04 Staff`, secciones 17 a 21, aprobadas del 12 al 18 de dic)

| Sección del Figma | Pantalla en código |
| --- | --- |
| 17 · Lote 2 · Flujo de entrada v2 | `inicio/`, `pin/`, `cuentas/` (entrar, crear, confirmar, recuperar) y `shared/ui/entrada-de-celular.ts` |
| 18 · Salidas, inicio claro y conectar pantalla | `shared/ui/salir.ts` y `conectar/` |
| 19 · Botones pequeños: conectar pantalla e invitar | `conectar/` y la hoja de «Más acciones» del staff (`staff/hoja-acciones.ts`, invitar) |
| 20 · La tele sabe si hay árbitro | `pantalla/` |
| 21 · Un solo árbitro, presentador y pantalla por sala | `shared/ui/aviso.ts` (aviso «¿Dejar entrar?», 15 s), `shared/ui/entrada-de-celular.ts`, `core/conexion-juego.ts` |

## Administración y cuentas (página `06 Admin`, sección 22, aprobada el 18 de dic)

| Figma | Pantalla en código |
| --- | --- |
| J2 y J3: entrada del superadmin y menú | `cuentas/temporal.ts`, `staff/menu-admin.ts` |
| J4 a J5d: usuarios | `usuarios/usuarios.ts`, `usuarios/modal-cuenta.ts`, `usuarios/confirmar-eliminar.ts` |
| J7 a J9: sesiones activas y espectador | `admin/sesiones/` |
| Preguntas (superadmin) | `preguntas/` |
| K1 a K3: Mi cuenta, eliminar mi cuenta y aviso «Cuenta eliminada» | `cuentas/mi-cuenta.ts`, `usuarios/confirmar-eliminar.ts`, `core/cuenta-eliminada.ts` |
| K4: pastilla «MI CUENTA» en la cabecera | `staff/menu-admin.ts` |
| L1, L2, L2b: «No molestar» del presentador | `presentador/boton-no-molestar.ts` |

## Presentador (página `05 Presentador`)

Sin cambios en el guion desde la 0.10. En P-PRE-07 y P-PRE-11 hay una nota `REVISAR v0.10`: el código tiene un encabezado y unas pestañas un poco distintos a los del marco. Lo nuevo del presentador (botón «No molestar» y su hoja) está en `06 Admin`, sección 22, L1 a L2b.

## Colores con más contraste (página `09 Contraste (aprobado v0.11)`)

Los valores de `src/styles/_tokens.scss` (amber-600 `#a65300`, danger `#b8141f`, equipo A `#c25700`, equipo B `#0e857a`, navy-600 `#6170b0`, cream-400 `#9c7d30`) los aprobó el dueño el 7 de dic de 2026 (v0.11) y ya son el modo `Valor` de la colección `Primitive colors`. El modo `Contraste v0.11 (aprobado; ya es Valor)` queda como registro y `Valor 0.9 (archivado)` guarda los colores anteriores.

## Pendiente (no existe en el código)

- Código QR de la sala (el juego usa el código y el número de pantalla; no hay QR en el código).
- Pantallas de Staff y Presentador como instancias: sus copias difieren de los componentes (tamaños y tipografías distintos); convertirlas pide primero unificar el diseño.
- Fuentes de las variables: los temporizadores (`timer/*`) y los tamaños mínimos de texto (`size/text-min-*`) viven en TypeScript, no en CSS, por eso no llevan sintaxis de código web.
