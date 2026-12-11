# 12. Figma: mapa de pantallas

Archivo de diseño: <https://www.figma.com/design/4o64VhKvbDRY2zT4sljuxi> (cuenta de Hotmail, equipo IYW).

- **Versión del Figma:** 0.10 (en revisión).
- **Fecha de sincronización:** 6 de diciembre de 2026, contra `main` en el commit `d84530a`.
- **Regla:** Figma manda en cómo se ve; `docs/03-reglas-del-juego.md` manda en cómo funciona. Si no coinciden, gana la regla y se abre un issue "desync".

Los marcos nuevos o cambiados de la 0.10 llevan al lado una nota visible: `NUEVO v0.10` o `CAMBIO v0.10`. Los marcos que se reemplazaron tienen una copia en la página `99 Archivo`, sección `v0.9 · Frames reemplazados por la v0.10`.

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
| `staff/preguntas*` (orden y revolver) | P-STF-31 a 35 `124:69`, `124:198`, `124:333`, `124:400`, `124:538`; Nueva partida con aleatorio `124:739` y `124:793` | PROPUESTA v0.11: asa de arrastre, subir y bajar, REVOLVER y orden aleatorio por partida; pendiente de aprobación, aún sin código en main |
| `staff/ronda-staff.ts` (modo manual) | P-STF-31 `119:221` | NUEVO: etiqueta Manual, sin «Ya repitió la pregunta» |
| `preguntas/preguntas.ts` | P-STF-26 `120:70`, P-STF-27 `120:113` | NUEVO: lista, buscador, filtro, aviso de menos de 8 |
| `preguntas/editor-pregunta.ts` | P-STF-28 `120:146`, P-STF-30 `120:245` | NUEVO: editor de 3 a 8 respuestas; eliminar con mantener pulsado |
| `preguntas/importar-preguntas.ts` | P-STF-29 `120:213` | NUEVO: importar CSV con vista previa |
| `pin/pin.ts`, `final-staff.ts` y el resto | P-STF-01, 07, 13 a 19, 21 a 25 | Sin cambios |

## Presentador (página `05 Presentador`)

Sin cambios en la 0.10. En P-PRE-07 y P-PRE-11 hay una nota `REVISAR v0.10`: el código tiene un encabezado y unas pestañas un poco distintos a los del marco.

## Colores con más contraste (página `09 Propuesta contraste`)

Los valores de `src/styles/_tokens.scss` (amber-600 `#a65300`, danger `#b8141f`, equipo A `#c25700`, equipo B `#0e857a`, navy-600 `#6170b0`, cream-400 `#9c7d30`) todavía no los confirma el dueño. En Figma viven como el modo `PROPUESTA contraste` de la colección `Primitive colors` y en la página 09. Los colores aprobados de la 0.9 (modo `Valor`) no se tocaron.

## Pendiente (no existe en el código)

- Sonido.
- Código QR de la sala.
