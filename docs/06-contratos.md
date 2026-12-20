# Contratos entre servidor y pantallas

Versión Navidad. Los tipos viven en C# (`src/Domain/Comandos.cs`, `src/Domain/Vistas.cs`) y se escriben a mano en TypeScript (`web/src/app/core/contratos.ts`). Una prueba compara ambos lados: `tests/Api.Tests/ContratosGoldenTests.cs` serializa las tres vistas (con todos sus campos) y un sobre de cada comando con las opciones JSON de producción en `web/src/app/core/contratos.golden.json`, y falla si el archivo cambia. Para aceptar un cambio de contrato: `ACTUALIZAR_GOLDEN=1 dotnet test` y actualizar `contratos.ts` en el mismo PR.

## Convenciones

- JSON en camelCase. Los enums viajan como **texto** (`"CaraACara"`, `"A"`).
- Fechas: epoch en milisegundos UTC (`venceEpochMs`).
- Sobre concreto `{ tipo, payload }` en ambos sentidos, porque SignalR no manda el discriminador de tipos polimórficos ([aspnetcore#52342](https://github.com/dotnet/aspnetcore/issues/52342)).

## Sesión (REST)

| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| `POST` | `/api/sesion` | `{ rol: "Staff" \| "Presentador", pin: "1234" }` | `204` + cookie `cc_sesion` (HttpOnly, SameSite=Strict). `401` si el PIN es incorrecto. `429` (con `Retry-After`) tras 5 fallos en 1 minuto desde la misma IP, o tras 30 fallos en 10 minutos entre todas las IP para ese rol. Una cookie emitida con un PIN anterior deja de valer (`401`) |
| `DELETE` | `/api/sesion` | — | `204`. Cierra la cookie. Si es un árbitro, también cierra las pantallas grandes que vinculó (R-SAL-12), salvo que ya lo hayan desplazado (R-SAL-14): entonces solo cierra su cookie y la pantalla sigue con el juego. |
| `POST` | `/api/sesion/codigo` | `{ codigo: "K7QM4P" }` | `200 { rol: "Staff" \| "Presentador" }` + cookie de esa sala (ADR 0018). `401` si no existe o la sala cerró; `429` (con `Retry-After`) tras 10 fallos en 1 minuto desde la misma IP. Con esa sesión, `/api/partida/actual`, `POST /api/partidas` y el hub solo alcanzan las partidas de la sala; `/api/preguntas` y descargar o borrar música dan `403` |
| `POST` | `/api/invitaciones` | — | `200 { arbitro, presentador }`: los códigos de la sala de casa (la crea si no existe; siempre los mismos). Solo con el PIN del árbitro (`401` sin sesión, `403` con un código) |
| `POST` | `/api/cuentas/sala` | — | `200 { arbitro, presentador }`: los códigos de la sala de la cuenta que entró con correo (la crea si no tiene; una abierta por cuenta, siempre los mismos). `401` sin sesión de cuenta |
| `POST` | `/api/cuentas/sala/entrar` | `?rol=arbitro` \| `?rol=presentador` en la URL (opcional; sin él es `arbitro`; otro valor da `400`) | Como `/api/cuentas/sala`, y además **entra a esa sala como árbitro** (o como presentador con `?rol=presentador`, para poder tomar ese rol, R-SAL-14): cambia la cookie por una de árbitro de su sala (`Staff`, solo ve y crea lo suyo; no alcanza lo del servidor ni `/api/invitaciones`) que conserva la marca de la cuenta: si la cuenta se borra o cambia su contraseña, deja de valer. `401` sin sesión de cuenta |
| `POST` | `/api/cuentas/sala/cambiar` | `{ rol: "arbitro" \| "presentador" }` | (La cookie se renueva si quien lo pide es el dueño dentro de su sesión de ese mismo rol, árbitro o presentador.) Otro código para ese rol en la sala de la cuenta: el anterior y sus conexiones dejan de valer (R-SAL-03). Si quien lo pide es el dueño dentro de su sesión de árbitro y cambia el del árbitro, su cookie se renueva y no se queda fuera. `200 { arbitro, presentador }`; `400` si el rol no existe; `401` sin sesión de cuenta |
| `POST` | `/api/cuentas/contrasena-temporal` | `{ correo, temporal, nueva }` | Con la temporal acertada, `/api/cuentas/entrar` contesta `409 { debeCambiar: true }` y no da cookie. Esto cambia la contraseña temporal del superadmin por una propia y abre la sesión: `204`. `400` si la temporal no sirve (o venció, 24 h), si la nueva no cumple las reglas o si es igual a la temporal. Con límite de intentos como `/entrar` |
| `GET` | `/api/cuentas/yo` | — | `200 { nombre, correo, rol, partidaEnCurso }` con `rol` = `ninguno` \| `admin` \| `superadmin` (R-ADM-01) y `partidaEnCurso` = hay una partida sin terminar en su sala (para avisarlo antes de eliminar la cuenta). `401` sin sesión de cuenta |
| `GET` | `/api/admin/acceso` | — | `204` si la cuenta es admin o superadmin; `403` si no tiene rol y `401` sin sesión. El rol se lee de la base de datos en cada petición, así que quitarlo vale desde la siguiente. Todo lo que cuelga de `/api/admin` usa esta política |
| `GET` | `/api/admin/auditoria?antes=&cuantas=` | — | Solo superadmin (`403` a un admin). `200 { registros: [{ id, cuando, actor, accion, objetivo, detalle }], siguiente }`: lo más nuevo primero, hasta 100 por página; `siguiente` es el id para pedir la página anterior con `antes` (R-ADM-06) |
| `GET` | `/api/admin/usuarios?buscar=&pagina=&tamano=` | — | Política Admin (`401` sin sesión, `403` sin rol). `200 { usuarios: [{ id, nombre, correo, rol, esYo, partidaEnCurso }], total, pagina, tamano }`: cuentas confirmadas, por nombre; `buscar` busca en nombre y correo; `tamano` hasta 50 (20 por defecto). `partidaEnCurso`: la cuenta tiene sala abierta con una partida sin terminar. `Cache-Control: no-store` (R-ADM-10) |
| `PATCH` | `/api/admin/usuarios/{id}` | `{ nombre }` | Edita el nombre (1 a 60). `204`; `400 { error: "nombre" }`. No pide contraseña. Se anota `editar-cuenta` (R-ADM-10) |
| `PUT` | `/api/admin/usuarios/{id}/rol` | `{ rol: "admin" \| "ninguno", contrasenaActual }` | Da o quita el rol de admin (un admin puede a otro admin). `204` (si ya lo tenía no cambia ni anota); `400 { error: "rol" }` con cualquier otro valor (el superadmin no se crea aquí). Se anota `dar-rol` o `quitar-rol` (R-ADM-10, R-ADM-11) |
| `DELETE` | `/api/admin/usuarios/{id}` | `{ contrasenaActual }` | Cierra su sala abierta, corta sus conexiones, borra la cuenta y su cookie deja de valer. `204`. Se anota `eliminar-cuenta` (con el detalle `con partida en curso` si la tenía) (R-ADM-10, R-ADM-11) |
| `POST` | `/api/admin/usuarios/{id}/correo` | `{ contrasenaActual, correoNuevo }` | Manda un código de 6 dígitos al correo NUEVO (vence en 15 minutos, 5 intentos). `202`; `400 { error: "correo" }` si no sirve; `409 { error: "correo-en-uso" }` si otra cuenta ya lo tiene (solo se le dice a un admin autenticado); `404` si el servidor no tiene proveedor de correo. 3 por correo cada 10 minutos (`429`). Si la cuenta es admin y quien pide no es superadmin: `403 { error: "solo-superadmin" }` (R-ADM-13) |
| `POST` | `/api/admin/usuarios/{id}/correo/confirmar` | `{ contrasenaActual, codigo }` | Con el código del correo nuevo cambia el correo (y el usuario de entrada) y cierra las sesiones de esa cuenta. `200 { correo }`; `400 { error: "codigo" }`; `409 { error: "correo-en-uso" }`. Se anota `cambiar-correo` (R-ADM-13) |
| — | `/api/admin/usuarios/{id}…` | — | En CUALQUIER operación: `404` si la cuenta no existe, `403 { error: "superadmin" }` si es el superadmin (nadie lo administra), `409 { error: "propia" }` si es quien actúa (para eso está «Mi cuenta»). Las acciones sensibles contestan `400 { error: "contrasena" }` si la contraseña de quien actúa no es la correcta y `429` tras 5 fallos en 10 minutos por cuenta que actúa (R-ADM-11) |
| `PATCH` | `/api/cuentas/yo` | `{ nombre }` | «Mi cuenta» (R-ADM-12): cambia el propio nombre. `204`; `400 { error: "nombre" }`; `401` sin sesión |
| `POST` | `/api/cuentas/yo/contrasena` | `{ contrasenaActual, nueva }` | Cambia la propia contraseña (8 o más, una mayúscula, un número; distinta de la actual). `204` y renueva la cookie de esta sesión; las demás sesiones de la cuenta dejan de valer. `400 { error: "contrasena" }` (la actual no es) o `{ error: "nueva" }`; `429` |
| `POST` | `/api/cuentas/yo/correo` | `{ contrasenaActual, correoNuevo }` | Manda el código al correo nuevo. `202` **también si ese correo ya tiene cuenta** (solo que no llega nada: no se revela). `400 { error: "correo" \| "contrasena" }` |
| `POST` | `/api/cuentas/yo/correo/confirmar` | `{ contrasenaActual, codigo }` | Confirma el cambio de correo propio: `200 { correo }`, la sesión actual sigue valiendo. `400 { error: "codigo" \| "contrasena" }` |
| `DELETE` | `/api/cuentas/yo` | `{ contrasenaActual }` | Elimina la propia cuenta (R-ADM-28): borra la cuenta, cierra su sala, termina sus partidas, corta sus conexiones y cierra la cookie. `204`; `400 { error: "contrasena" }`; `403 { error: "superadmin" }` (el superadmin no puede, R-ADM-27); `401` sin sesión; `429` |
| `GET` | `/api/admin/sesiones?buscar=` | — | Admin o superadmin (R-ADM-20). `200 { salas: [{ id, nombre, dueno: { nombre, correo } \| null, tuya, conectados, arbitro, presentador, pantalla, partida: { id, fase, ronda: { numero, total } \| null, a: { nombre, puntos }, b: { nombre, puntos } } \| null, desde }] }`: solo salas en línea, «tuya» primero y luego por nombre; `buscar` filtra por sala, nombre o correo del dueño. Sin códigos ni PIN. `401` sin sesión, `403` sin rol |
| `GET` | `/api/admin/sesiones/{salaId}` | — | `200 { id, nombre, dueno, tuya, creada, conexiones: [{ rol: "arbitro" \| "presentador" \| "pantalla", cuenta: nombre \| null, desde }], espectadores, partidaActiva: id \| null, partida: (el mismo resumen de la lista) \| null }`. `404` si la sala no está abierta o es la de casa |
| `POST` | `/api/admin/sesiones/{salaId}/tomar` | `?rol=arbitro` \| `presentador` (opcional; sin él, árbitro; otro valor `400`) | R-ADM-22. `200 { rol }` y cambia la cookie por una de esa sala que conserva la marca de la cuenta; corta las conexiones de la cuenta en otras salas. Después se llama a `TomarControl` por el hub. `404` sala no abierta. Audita `tomar-control` |
| `POST` | `/api/admin/sesiones/{salaId}/cambiar-codigos` | `{ rol?: "arbitro" \| "presentador" }` (sin rol, ambos) | R-ADM-23. `204`; no devuelve los códigos nuevos. Audita `cambiar-codigos` |
| `POST` | `/api/admin/sesiones/{salaId}/desconectar` | `{ rol?: "arbitro" \| "presentador" }` | R-ADM-23. `200 { desconectadas }`. Audita `desconectar` |
| `POST` | `/api/admin/sesiones/{salaId}/terminar-partida` | `{ contrasena }` | R-ADM-21, R-ADM-24. `204`; `400 { error: "contrasena" }` si la contraseña actual de quien actúa falta o es mala (`429` tras 5 intentos en 10 minutos); `409 { error: "sin-partida" }` si no hay partida en curso, `409 { error: "no-se-pudo" }` si no aceptó terminar; `403 { error: "superadmin" }` en la sala del superadmin (R-ADM-27). Audita `terminar-partida` |
| `POST` | `/api/admin/sesiones/{salaId}/cerrar` | `{ contrasena }` | R-ADM-21, R-ADM-24. `200 { desconectadas }`; `400`, `429` y `403` igual que arriba. Audita `cerrar-sala` |
| `POST` | `/api/vinculos` | — | La pantalla pide vincularse (sin sesión): `200 { numero, token, secreto, venceEnSegundos }`. 10 por minuto por IP (`429`) |
| `POST` | `/api/vinculos/confirmar` | `{ numero }` o `{ token }` | La confirma un árbitro: `204`; `404` si no existe, venció o ya se confirmó; 10 fallos por minuto por IP (`429`) |
| `POST` | `/api/vinculos/canjear` | `{ secreto }` | La pantalla pregunta: `202` pendiente; `204` con cookie de tablero (una sola vez); `410` no existe o venció |
| `GET` | `/api/vinculos/estado?partida=` | — | La pantalla pregunta cada 3 s (R-SAL-12): `200 { vinculada, arbitro }`; `arbitro: false` solo si está vinculada y su partida no tiene staff conectado |
| `GET` | `/api/partida/actual` | — | `{ partidaId }` o `404` |
| `POST` | `/api/partidas` | `{ equipoA: { nombre, integrantes?[] }, equipoB: {…}, multiplicadores?: number[], ordenAleatorio?: boolean, modoManual?: boolean, musica?: string }` | `201 { partidaId }`. Solo staff. Los integrantes son opcionales (R-CTL-02: sin ellos responde el equipo con su nombre); el nombre es obligatorio. Usa las preguntas del CSV. `ordenAleatorio` (por defecto **`true`** si no viene, D-43): baraja la copia de preguntas de la partida al crearla (prefiere las que menos han salido en partidas anteriores); con `false` queda en el orden del CSV. `modoManual` (por defecto **`true`** si no viene, D-44): la partida nace sin relojes; con `false` nace con relojes. Se guarda en la configuración de la partida. `musica` (D-49): id de una pista de `GET /api/musica`; sin valor usa la de por defecto. `400` (`errors.musica`) si el id no existe o la pista no está descargada ("Esa canción no está descargada en el servidor"). `429 { error }` si ya hay `Juego__MaxPartidasActivas` partidas sin terminar (tras caducar las abandonadas) |
| `GET` | `/salud` | — | `200 { estado: "ok" }` |
| `GET` | `/ops/estado` | header `X-Ops-Clave` | `{ partidasActivas: [...] }` |
| `POST` | `/ops/respaldo` | header `X-Ops-Clave` | `{ archivo }` (`VACUUM INTO`) |

- En la web, `/` pide el código y `/c/<código>` (enlace de invitación) lo canjea solo y lleva a la pantalla del rol.
- Los PIN de staff y presentador se configuran en el servidor (`.env`: `PIN_STAFF`, `PIN_PRESENTADOR`). Nunca se muestran en el proyector.
- El tablero no necesita PIN: solo recibe la vista del tablero, que no tiene nada secreto.

## Preguntas (REST, solo Staff)

Editan `preguntas.csv` (D-40). Piden cuenta admin o superadmin (R-ADM-03): sin sesión `401`, con el PIN, un árbitro de sala o una cuenta sin rol `403`. Las respuestas llevan `Cache-Control: no-store`. Los cambios (también el orden, D-42) aplican desde la siguiente partida (D-34). Los textos y límites se validan con el mismo criterio del lector del CSV; un rechazo da `400` con `errors.pregunta`.

| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| — | `/api/preguntas/*` | — | **Todas las rutas de preguntas piden cuenta admin o superadmin (R-ADM-03).** El PIN de staff y los árbitros de sala reciben `403`, una cuenta sin rol `403` y sin sesión `401`; ninguna respuesta de error trae preguntas |
| `GET` | `/api/preguntas` | — | `{ preguntas: [{ id, categoria, pregunta, respuestas: [{ numero, texto, puntos }] }], descartadas: [{ linea, mensaje }], total, minimoParaEmpezar: 8, advertencia }`. `descartadas` son las líneas inválidas del archivo (el juego las ignora) |
| `POST` | `/api/preguntas` | `{ categoria, pregunta, respuestas: [{ texto, puntos }] }` | `201 { pregunta, total, advertencia }`. El id lo genera el servidor (siguiente número libre con el prefijo de los existentes). `409` si el banco ya tiene 500 |
| `PUT` | `/api/preguntas/{id}` | igual que `POST` | `200 { pregunta, total, advertencia }`; `404` si no existe. El id no cambia |
| `DELETE` | `/api/preguntas/{id}` | — | `200 { pregunta, total, advertencia }` (la pregunta quitada); `404` si no existe |
| `POST` | `/api/preguntas/importar?modo=combinar\|reemplazar&aplicar=true\|false` | el CSV (`text/csv`, UTF-8, hasta 1 MiB; `413` si pasa) | `{ modo, aplicado, validas, invalidas, errores: [{ linea, mensaje }], nuevas, actualizadas, totalResultante, advertencia, motivo }`. Sin `aplicar=true` es solo vista previa y no cambia nada. `combinar` reemplaza por id y agrega las nuevas; `reemplazar` deja solo las válidas del archivo. Con 0 válidas no se aplica (`motivo`) |
| `PUT` | `/api/preguntas/orden` | `{ ids: string[] }`: **todos** los ids del banco en el orden nuevo | `200 { preguntas, total, advertencia }` (el banco ya guardado, en ese orden). `400` (`errors.ids`) si la lista está vacía, tiene ids vacíos o repetidos; `409 { error }` si falta o sobra algún id (el banco cambió: recargar) y entonces no se escribe nada (D-42) |
| `POST` | `/api/preguntas/revolver` | — | `200 { preguntas, total, advertencia }` con todo el banco barajado al azar (Fisher-Yates criptográfico; con 2 o más preguntas siempre cambia el orden) (D-42) |
| `GET` | `/api/preguntas/exportar` | — | `200 text/csv` (`preguntas.csv`), mismo encabezado. Las celdas que empiezan con `=`, `+`, `-` o `@` salen con una comilla simple delante (anti inyección de fórmulas en Excel); lo guardado no cambia |

- `advertencia` (texto o `null`) avisa de que quedan menos de 8 preguntas válidas (D-14); no impide guardar.
- Límites: id 20, categoría 40, pregunta 200 y respuesta 80 caracteres; de 3 a 8 respuestas con puntos enteros positivos y sin repetir; 500 preguntas como máximo.
- Ordenar y revolver reescriben el archivo con las mismas garantías que editar: cerrojo, copia de respaldo antes y escritura a un temporal que se renombra encima. Un id `orden` o `revolver` no se puede editar por `PUT`/`POST` con ese nombre de ruta (las rutas literales van primero).
- Antes de cada cambio se copia `preguntas.csv` a `Juego__CarpetaRespaldos` como `preguntas-AAAAMMDD-HHmmss-fff-NN.csv` y se conservan las últimas 20 (`Juego__RespaldosDePreguntasAConservar`).

## Música (REST)

Catálogo de canciones del tablero (D-49). `catalogo.json` va embebido en el servidor; solo la pista `porDefecto` viaja en el repo. Las demás se descargan a `/data/musica` cuando el staff lo pide, **solo desde la `url` del catálogo** (el cliente nunca manda una URL). Descargar o borrar música no afecta a la partida en curso y no se bloquea con una partida activa.

| Método | Ruta | Respuesta |
|---|---|---|
| `GET` | `/api/musica` | Público, `Cache-Control: no-store`. Arreglo de `{ id, titulo, autor, licencia, urlLicencia, requiereAtribucion, atribucion, tematica, duracionSegundos, fuente, url, bytes, vozNoVerificada, descripcion, porDefecto, descargada }`. `url` es el enlace original (para la vista previa en el navegador, no el archivo del servidor); `descargada` es siempre `true` para la de por defecto |
| `POST` | `/api/musica/{id}/descargar` | Solo staff (`401` sin sesión, `403` con la del presentador). `200` con la pista actualizada (misma forma que un elemento de la lista); si ya estaba descargada responde `200` sin volver a bajar. `404 { error }` id desconocido. `409 { error }` si esa pista ya se está descargando (no espera: responde de inmediato). `502 { error }` si falla la fuente (no responde, redirige a un destino no permitido, pasa del tamaño esperado o el archivo cambió: "El archivo de la fuente cambió…") |
| `DELETE` | `/api/musica/{id}` | Solo staff. `204` (idempotente si no estaba descargada); `404` desconocida; `400` si es la de por defecto; `409` si se está descargando |
| `GET` | `/api/musica/{id}/archivo` | Público (el tablero no tiene sesión). Sirve el archivo descargado con soporte de `Range` (`206`) y `Content-Type` por extensión (`.mp3` `audio/mpeg`; `.ogg` y `.opus` `audio/ogg`), `Cache-Control: public, max-age=3600`. `404` si no está descargada, si el id no existe **o si es la de por defecto**: esa sale del sitio estático en **`/musica/deck-the-halls.opus`** y el cliente usa esa ruta para ella |

## Hub SignalR `/hub/juego`

### Cliente → servidor

| Método | Argumentos | Devuelve |
|---|---|---|
| `Unirse` | `partidaId: string, rol: "Tablero" \| "Staff" \| "Presentador"` | El sobre `Vista` actual de ese rol. Con código de sala, el árbitro y el presentador son uno por sala (R-SAL-13): si otro celular ya lo es, `HubException("Ocupado: …")`; el mismo celular (parámetro de la URL `?instancia=`) entra sin preguntar y reemplaza su conexión anterior. Si el organizador sacó a este celular y aún tiene el puesto: `HubException("Desplazado: …")`. El rol se valida contra la cookie (el tablero no la necesita). Sin cookie solo se puede abrir la partida actual: la última creada o una activa |
| `InformarSonido` | `activo: boolean` | Nada. Solo lo acepta una conexión unida como `Tablero` (otro rol, o sin `Unirse`, recibe `HubException`): el proyector avisa si ya activó el sonido de la PC (el navegador exige un clic) y el servidor lo refleja en `VistaStaff.tablero`. **No es un comando**: no pasa por el motor ni el log, y no pausa nada (D-51). Cada conexión nueva del tablero empieza con el sonido sin activar, así que repite el aviso tras cada `Unirse` |
| `Enviar` | `SobreComando` | `ResultadoComando`. Solo lo acepta una conexión unida como `Staff`; el tablero y el presentador reciben `NoPermitido` con `version: 0` sin que el comando llegue a la partida |
| `PedirEntrada` | `rol: "Staff" \| "Presentador"` | `{ estado: "Esperando" \| "Libre" \| "Ocupado" \| "Desalojado" \| "NoAtiende", vence, puedeTomar }` (R-SAL-13). `NoAtiende`: el titular activó «No molestar» (R-SAL-16); `vence` es cuándo termina y a él no se le avisa. `Desalojado`: el organizador sacó a este celular y sigue teniendo el puesto; no corre ningún plazo. `puedeTomar`: quien pregunta es el dueño de la sala y puede llamar a `TomarControl`. Para un celular que recibió `Ocupado:` al unirse: avisa al que ocupa el rol y corre el plazo (15 s, `Juego__PlazoDeEntradaSegundos`). `Libre`: ya puede llamar a `Unirse`. `Ocupado`: otro celular ya está esperando. El resultado llega por `EntradaResuelta`. |
| `NoMolestar` | `rol: "Staff" \| "Presentador"`, `activo: bool` | `{ activo, hasta }` (R-SAL-16). Solo el titular de ese rol; `hasta` es la hora del servidor en que termina (10 min, `Juego__NoMolestarSegundos`) o `null` si se apagó. `HubException("NoPermitido: …")` si esta conexión ya no es la titular. Se reinicia al cambiar de conexión o salir el titular. |
| `TomarControl` | `rol: "Staff" \| "Presentador"` | `{ estado: "Tomado" \| "NoEsDueno" }` (R-SAL-14, R-ADM-22). Solo el dueño de la cuenta o una cuenta con rol admin (con la cookie que da `/api/admin/sesiones/{salaId}/tomar`), con su cookie de sala (el servidor vuelve a comprobar cuenta vigente y anfitriona en cada llamada). `Tomado`: ya es el titular y debe llamar a `Unirse`; el que lo era recibe `Desplazado` con motivo `Organizador`. `HubException("NoPermitido: …")` con PIN de casa o sin el rol en la cookie; `HubException("Limitado: …")` pasando de 3 tomas por minuto. |
| `Espiar` | `salaId: string` | `{ salaId, partidaId: string \| null, tablero, staff, presentador }` con la última vista de cada rol (R-ADM-25). Solo cuentas con rol admin o superadmin (leído de la base de datos en cada llamada); `HubException("NoPermitido: …")` con PIN, código, cuenta sin rol o sin sesión; `NoEncontrada` si la sala no está abierta. Se une a los grupos de las tres vistas pero no es árbitro, presentador ni pantalla: no manda comandos (`Enviar` lo rechaza) ni llama a `Unirse`. Sin partida en curso, `partidaId` es `null` y hay que volver a llamar cuando aparezca una. Audita `espiar` al empezar a mirar |
| `ResponderEntrada` | `permitir: boolean` | `boolean`. Lo llama el celular que ocupa el rol: `true` deja entrar al que espera (y él sale), `false` lo rechaza. |
| `CancelarEntrada` | — | Nada. El que esperaba se arrepintió; al que ocupa el rol se le quita el aviso (`SolicitudCancelada`). |

```ts
interface SobreComando {
  tipo: string;            // nombre del record C#: "MarcarPrimero", "Revelar", ...
  commandId: string;       // uuid generado por la pantalla; se reintenta con el mismo
  turnoId: number | null;  // el que traía la última vista; obligatorio salvo en Pausar, Reanudar, TerminarPartida, CambiarModoManual y AjustarAudio (D-35, D-41)
  payload: object;         // { equipo: "A" } | { numero: 3 } | {}
}
interface ResultadoComando {
  aceptado: boolean;
  rechazo: { codigo: CodigoRechazo; mensaje: string } | null;
  version: number;
}
```

### Servidor → cliente

| Evento | Payload |
|---|---|
| `Vista` | `{ tipo: "Tablero" \| "Staff" \| "Presentador", epoca: string, seq: number, payload: VistaTablero \| VistaStaff \| VistaPresentador }` |
| `Aviso` | `{ tipo: "Deshacer" \| "Rechazado", texto: string }` (dura 3 s en pantalla, R-DSH-04) |
| `SolicitudDeEntrada` | `{ rol, vence }`. Al titular: otro celular pide entrar a su rol (R-SAL-13). |
| `SolicitudCancelada` | `{}`. Al titular: el que esperaba se arrepintió o se cayó. |
| `EntradaResuelta` | `{ resultado: "Permitida" \| "Rechazada" \| "Vencida" \| "Cancelada" \| "Desplazada" }`. Al que pidió entrar. `Desplazada`: el organizador tomó el control mientras esperaba (R-SAL-14); no cuenta como «no». |
| `Desplazado` | `{ rol, motivo: "Cedio" \| "Organizador" \| "Pantalla" }`. Al que dejó de ser titular; su conexión se corta unos 300 ms después. `Organizador`: el dueño de la cuenta tomó el control (R-SAL-14). `Pantalla`: otra pantalla grande se abrió en la misma sala y reemplazó a esta (R-SAL-15); no debe volver a unirse sola. Los clientes anteriores ignoran `motivo`. |

- `epoca` es un uuid que el servidor genera cada vez que arranca. `seq` es propio de cada rol y crece de uno en uno **dentro de una época**.
- La pantalla guarda `(epoca, seq)` de la última vista. Una vista del evento `Vista` se aplica si su `epoca` es distinta (el servidor se reinició: se reinicia el contador) o si su `seq` es mayor; si no, se ignora.
- La respuesta de `Unirse` **siempre reemplaza** la vista y el contador `(epoca, seq)`, aunque su `seq` sea menor o igual.
- Al reconectar, la pantalla vuelve a llamar `Unirse` y recibe la vista completa.
- Una partida terminada (`Terminada` o `Abandonada`) ya no se guarda en memoria: `Unirse` la reconstruye desde el log y responde con `seq: 0`. Después ya no llegan más eventos `Vista` de esa partida.

**Límites (configurables, ver docs/11):** hasta 500 conexiones a la vez y 40 por IP (la que sobra se cierra), 60 llamadas por conexión cada 10 segundos (`HubException` "Limitado", la conexión sigue abierta) y mensajes de 8 KB como máximo (uno mayor cierra la conexión).

## Comandos (versión Navidad)

Todos los manda el **staff**, salvo `RelojVencido` (sistema). El presentador es solo lectura en Navidad.

| Tipo | Payload | Fases | Reglas |
|---|---|---|---|
| `EmpezarPartida` | — | Preparando | R-PRE-03, R-PRG-02 |
| `MarcarPrimero` | `{ equipo }` | CaraACara · EsperandoBoton, Desempate | R-CAC-01, D19 |
| `OtraVez` | — | CaraACara, Desempate | R-CAC-02, R-CAC-11 |
| `ResponderCara` | `{ numero: number \| null }` | CaraACara · Responde*, Desempate | R-CAC-03 a 06, 08 |
| `RepetidaCara` | — | CaraACara · Responde* | R-CAC-07 |
| `YaRepeti` | — | Control · EsperaYaRepeti (nunca en modo manual: ahí el paso no existe) | R-CTL-03, R-GEN-04 |
| `Revelar` | `{ numero }` | Control · Respondiendo (o EsperaYaRepeti, D-25) | R-CTL-01, 08 |
| `MarcarX` | — | Control (cualquier subestado, D-25) | R-CTL-07 |
| `MarcarRepetida` | — | Control · Respondiendo | R-CTL-06 |
| `DarMasTiempo` | — | Aviso de tiempo del turno o del cara a cara, una vez (D-24) | R-CTL-05, R-CAC-03 |
| `ResponderRobo` | `{ numero: number \| null }` | Robo | R-ROB-01, 04, 05 |
| `RepetidaRobo` | — | Robo | R-ROB-03 |
| `AsignarControl` | `{ equipo }` | Solo en modo manual, con la ronda abierta (D-46 quitó el paso EligeControl) | R-GEN-04 |
| `ElegirPregunta` | `{ preguntaId }` | PreguntasAgotadas | R-PRG-03 |
| `LanzarMoneda` | — | Desempate · Sorteo | R-DES-03 |
| `CambiarModoManual` | `{ activo }` | No terminal | R-GEN-04 |
| `CambiarPreguntaMuerteSubita` | — | Solo con el aviso de cambio pendiente (`VistaStaff.cambioPreguntaPendiente`) | R-CAC-15, D-52 |
| `SeguirMuerteSubita` | — | Solo con el aviso de cambio pendiente | R-CAC-15, D-52 |
| `AlternarPreguntaEnTablero` | — CaraACara y Desempate con pregunta abierta. Sin acción deshacible ni cambio de `turnoId` | D-45 |
| `ConfirmarReparto` | `{ equipo: "A" \| "B" }` | FinRonda, con un equipo distinto del beneficiario actual (corrección; sin equipo → `EstadoInvalido`) | R-BAN-02, D-36 |
| `AjustarMarcador` | `{ equipo, puntos, motivo }` | FinRonda (o no terminal en modo manual) | R-BAN-04, R-GEN-04 |
| `AjustarAudio` | `{ volumen (0 a 100, efectos), silenciado, musica, efectos, volumenMusica? (0 a 100, por defecto 100) }` | Partida no terminal. No pasa por el motor ni va al log; sin `turnoId`. Cualquiera de los dos volúmenes fuera de 0 a 100 → `DatosInvalidos` | D-41, D-51 |
| `RevelarRestante` | `{ numero }` | FinRonda, con esa respuesta sin salir y aún sin mostrar (si no → `DatosInvalidos`) | R-BAN-03, D-38 |
| `RevelarRestantes` | — | FinRonda, con al menos una por mostrar (si no falta ninguna → `EstadoInvalido`) | R-BAN-03, D-38 |
| `SiguienteRonda` | — | Preparando ya empezada, o FinRonda ya repartida y con todas las restantes mostradas (con alguna por mostrar → `EstadoInvalido`) | R-GEN-01, D-38 |

`RevelarRestante` y `RevelarRestantes` no cambian el `turnoId`, no son una acción deshacible (no borran ni reemplazan el Deshacer del cierre) y no tocan banco ni marcador. Como el resto, llevan `commandId` (idempotente) y `turnoId` (obligatorio).
| `Pausar` / `Reanudar` | — | No terminal, con la primera ronda ya abierta. `Pausar` con rol `Sistema` = pausa automática (D-21) | R-PAU-01 a 05 |
| `Deshacer` | — | Ronda abierta | R-DSH-01 a 04 |
| `TerminarPartida` | — | No terminal | R-FIN-02, R-FIN-04 (el servidor la manda a una partida abandonada) |
| `RelojVencido` | `{ timerId, generacion }` | Con reloj. Uno viejo se acepta sin eventos (D-22) | ADR 0004 |

Relojes: `timerId` es `"R5"` (cara a cara y turno) o `"R10"` (robo). La generación crece en toda la partida.

## Eventos del log

Los define `src/Domain/Eventos.cs` (records que heredan de `EventoJuego`, solo propiedades `init` con tipos simples, enums y listas). Se guardan como JSON con su nombre de tipo y reconstruyen el estado con `IMotor.Aplicar`. Cada acción deshacible empieza con `AccionRegistrada` y `Deshacer` agrega el compensatorio `AccionDeshecha` (ADR 0003). Los relojes del motor salen como `OrdenReloj` y también quedan en el log como `RelojIniciado` y `RelojCancelado`.

## Códigos de rechazo

| Código | Cuándo | Qué muestra el staff |
|---|---|---|
| `NoPermitido` | Ese rol no puede mandar ese comando | — (no debería verse: el botón no existe) |
| `EstadoInvalido` | No aplica en la fase actual | "Esa acción ya no aplica" |
| `TurnoObsoleto` | El turno cambió mientras tocabas | "Esa acción ya no aplica" (componente Aviso · celular) |
| `DatosInvalidos` | Número de respuesta inexistente, motivo vacío, comando de juego sin `turnoId` (D-35) | "Revisa los datos" |
| `PreguntasInsuficientes` | Faltan preguntas para empezar | "Faltan preguntas para empezar" |

Un `commandId` repetido no es error: devuelve el mismo resultado que la primera vez.

## Vistas

Ver `src/Domain/Vistas.cs`. Lo esencial:

- `VistaTablero.casillas[i].texto` y `.puntos` son **null** si la casilla no está revelada. En `FinRonda`, cada restante que el staff muestra (`RevelarRestante`) llega con `revelada: false`, su `texto` y `puntos: 0`, y el tablero la pinta apagada, sin etiqueta; mientras el staff no la muestre sigue en null (R-BAN-03, D-38).
- `VistaTablero.fallo` (`{ id, tipo, equipo } | null`): el último fallo de la partida, para animar la X grande (D-39). `tipo` es `CaraACara` ("No está"), `Turno` (X del equipo en control) o `Robo` (el rival no acertó; llega ya con la fase en `FinRonda`); `equipo` es el que falló. `id` solo crece (también después de Deshacer), así que la pantalla anima solo un `id` que no había visto: la primera vista que recibe, o una reconexión con el mismo `id`, no la repite. Es null al abrir una ronda o el desempate. No lleva texto de respuestas (ADR 0009). El tablero anima `CaraACara` y `Robo`; la X de turno ya sale del contador `xs`.
- `VistaTablero.pregunta` es null en el cara a cara y el desempate mientras el staff no la muestre con el ojo (`AlternarPreguntaEnTablero`, D-45); desde que se gana el control (`Control`, `Robo`, `FinRonda`) llega siempre. Nunca trae respuestas sin revelar.
- `VistaStaff.cambioPreguntaPendiente` (`boolean`): true cuando pasaron 3 ciclos de muerte súbita sin acierto, queda un reemplazo y la partida no cambia sola (D-52): el staff debe elegir `CambiarPreguntaMuerteSubita` o `SeguirMuerteSubita`; sin reloj mientras tanto.
- `VistaStaff.preguntaEnTablero` (`boolean`): si el tablero muestra ahora la pregunta. Con el ojo del staff, solo cambia en el cara a cara y el desempate (D-45). La pregunta del staff (`VistaStaff.pregunta`) siempre viene.
- `VistaStaff.comandosPermitidos` dice qué botones mostrar. La pantalla no decide reglas. El servidor lo calcula preguntándole al motor si aceptaría cada comando, así que nunca contradice a `Decidir`.
- `VistaStaff.beneficiario` (`"A" | "B" | null`): en `FinRonda`, el equipo al que el servidor repartió el banco; null en las demás fases. La pantalla lo usa para mostrarlo y para ofrecer `ConfirmarReparto` al otro equipo (R-BAN-02).
- `VistaStaff.restantesPorMostrar` (`number[]`): en `FinRonda`, los números de las respuestas que faltaron y el tablero aún no muestra; vacío en las demás fases o si no faltó ninguna. Con la lista vacía, `SiguienteRonda` está permitido (D-38).
- `VistaTablero.audio` y `VistaStaff.audio` (`{ volumen, silenciado, musica, efectos, volumenMusica } | null`; `volumen` es el de los efectos y `volumenMusica` el de la música, D-51): el sonido del tablero que fijó el staff con `AjustarAudio` (D-41). En el tablero es null si nunca se tocó (usa sus preferencias locales); en el staff siempre trae valores (de arranque: 70, false, true, true, 100). Vive solo en memoria del servidor. Un servidor o una vista sin `volumenMusica` (anterior a D-51) cuenta como 100: la música suena a su volumen base.
- `VistaStaff.tablero` (`{ conectado, sonidoActivo }`, D-51): si hay un tablero conectado a la partida y si ya activó el sonido en su PC. Lo informa el tablero con `InformarSonido`; el servidor lo guarda en memoria junto a las conexiones y lo pone solo en la vista del staff (el tablero y el presentador no lo ven). Con varios tableros abiertos, `conectado` es "hay alguno" y `sonidoActivo` "alguno lo activó". Solo informa: no lo usa `VigilanteDeConexiones` ni pausa la partida.
- `VistaStaff.preguntasLibres` (`{ id, categoria, texto }[]`) trae las preguntas que se pueden elegir en `PreguntasAgotadas` (R-PRG-03); vacío en las demás fases. Si viene vacío en esa fase, se sigue con la hoja impresa.
- `VistaComun.ronda` es null antes de EMPEZAR y trae `numero: 0` en la pantalla "Reglas" (D-28).
- `VistaComun.reloj`: corriendo trae `venceEpochMs`; en pausa, `restanteMs` (null en la pausa recuperada); con un aviso de tiempo pendiente, `restanteMs: 0` (el tablero muestra 0:00).
- `VistaComun.ciclo`: ciclo del cara a cara o del desempate (1, 2 o 3); null fuera del cara a cara.
- `VistaComun.modoManual`: true si está el modo manual (R-GEN-04): no hay relojes ni avisos de tiempo. Las partidas nuevas nacen con él en `true` (D-44).
- `VistaComun.musica` (`string`, nunca null): id de la canción de la partida (D-49), ya resuelta: la elegida al crearla o, si no hubo (o es una partida guardada antes), la de por defecto. El cliente pide `/api/musica/{id}/archivo` (o `/musica/deck-the-halls.opus` si es la de por defecto) y, si el archivo da 404, cae a la de por defecto. Va en las tres vistas.
- Web (D-49): el staff elige la canción al crear la partida (`SelectorMusica`/`ElegirCancion`: vista previa con la `url` de la fuente, descarga con `POST /api/musica/{id}/descargar`, solo se puede elegir una descargada; sin elegir no se manda `musica`). El tablero reproduce `comun.musica` en bucle a volumen bajo (0,25; 0,1 mientras suena un efecto grande), solo con el sonido activado y sin silencio, en pausa se pausa y al terminar se suelta. La ruta pública `/creditos` lista las pistas descargadas con licencia, página de la obra y atribución. El servidor no define CSP ni `media-src`, así que no hay nada que permitir.
- `VistaComun.preguntaDesempate`: 1 o 2 durante el desempate (también en el sorteo y al terminar por desempate); null fuera de él.
- `VistaComun.ahoraEpochMs`: hora del servidor al proyectar la vista. El cliente calcula `desfase = ahoraEpochMs - Date.now()` al recibirla y anima el reloj con `venceEpochMs - (Date.now() + desfase)`. Cambia en cada vista, pero no cuenta como cambio: si solo cambió la hora, el servidor no manda vista nueva ni sube el `seq`.
- `VistaComun.intentos` (`{ equipo, jugador, noEsta, numero, texto, puntos }[]`): lo ya dicho en el cara a cara actual, en orden (primero y rival). `numero`, `texto` y `puntos` solo vienen si esa respuesta está revelada; con "No está", `noEsta: true` y los tres en null. Va a las tres vistas, también al tablero, porque nunca lleva texto oculto. Se vacía al empezar un ciclo nuevo o al ganarse el control; en el desempate queda a la vista al terminar.
- `IProyector` recibe la hora: `Tablero(estado, ahora)`, `Staff(estado, ahora)`, `Presentador(estado, ahora)`.
- `VistaPresentador.guion` es el texto "Di esto" del momento.

## Decisiones de esta versión (respuestas a dudas de los ADR)

| Duda | Decisión |
|---|---|
| ¿El presentador puede deshacer en Navidad? | No. En Navidad es solo lectura; el dueño del control siempre es el staff |
| ¿Cuánto se recuerdan los `commandId`? | Toda la partida (están en el log) |
| ¿Qué ve el tablero al cerrar una ronda con casillas sin revelar? | Se revelan con su texto y se marcan como "valen 0" (R-BAN-03) |
| ¿"Otra vez" cuenta como ciclo del tope de 3 (R-CAC-09)? | No. Solo cuenta un ciclo en el que respondieron los dos |
| ¿Dónde ve el staff su PIN? | Se configura en el `.env` del servidor; Gilberto se lo da al staff en persona |
| ¿Cómo se protege `/ops/*`? | Header `X-Ops-Clave` con el valor de `OPS_CLAVE` del `.env` |
| Rate limit del PIN | 5 intentos por minuto por IP y 30 por 10 minutos por rol (todas las IP); el que pasa el límite devuelve `429` |
| ¿El presentador necesita PIN? | Sí: su vista trae todas las respuestas |
| Privacidad en Navidad | No se guardan datos del público (no hay encuesta). Solo nombres de equipos e integrantes que pone el staff |
| Respaldos `VACUUM INTO` | En `/data/respaldos`, se guardan los últimos 10 |
| Respaldos de `preguntas.csv` | Antes de cada edición desde `/staff/preguntas` (D-40), en la misma carpeta, con el prefijo `preguntas-`; se guardan los últimos 20 |
