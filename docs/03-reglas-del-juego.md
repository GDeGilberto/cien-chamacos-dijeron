# Reglas del juego

Fuente de verdad del comportamiento. Si el código, una prueba o Figma dicen otra cosa, gana este documento y se abre un issue `desync`.

- Cada regla tiene un ID (`R-CAC-05`). El mismo ID va en pruebas, issues, Figma y [contratos](06-contratos.md).
- Las reglas de la **versión Navidad** tienen escenario Dado/Cuando/Entonces (Given/When/Then) con números. Las demás tienen solo enunciado y se detallan en la F1.
- Términos: ver el [glosario](glosario.md). Pruebas: ver [10-pruebas.md](10-pruebas.md).

## 1. Actores y comandos

En Navidad **solo el staff manda comandos de juego**. Es el único dueño del control (R-GEN-03).

| Actor | Qué manda | Qué recibe |
|---|---|---|
| Staff (celular) | Todos los comandos de juego | Su vista, con las respuestas ocultas |
| Presentador (celular) | Nada: en Navidad es solo lectura del guion | Su vista y el guion |
| Tablero (PC) | Nada: es solo pantalla ([ADR 0012](adr/0012-fuente-del-cara-a-cara.md)) | Su vista, **nunca** respuestas sin revelar |
| Sistema (servidor) | `RelojVencido`, pausa automática, recuperación | — |

Comandos (nombres de `src/Domain/Comandos.cs`). La partida se crea antes por REST (`POST /api/partidas`, D-01).

| Comando | Para qué | Reglas |
|---|---|---|
| `CambiarModoManual(activo)` | Activa o quita el modo manual sin relojes (las partidas nuevas ya nacen con él activo, D-44) | R-GEN-04 |
| `CambiarPreguntaMuerteSubita` / `SeguirMuerteSubita` | Respuesta del staff al aviso «¿Cambiamos de pregunta?» de la muerte súbita | R-CAC-15, D-52 |
| `AlternarPreguntaEnTablero` | El ojo de la pregunta: muestra u oculta en el tablero la pregunta del cara a cara o del desempate | D-45 |
| `EmpezarPartida` | Reserva preguntas y presenta a los equipos | R-PRE-03, R-PRG-02 |
| `SiguienteRonda` | Abre la siguiente ronda, el desempate o el final (la ronda anterior ya está repartida y con todas las restantes mostradas, D-38) | R-GEN-01, R-FIN-01 |
| `MarcarPrimero(equipo)` | Qué equipo ganó el botón | R-CAC-01 |
| `OtraVez` | Repetir el duelo (no se vio quién fue, o reiniciar botones) | R-CAC-02, R-CAC-11 |
| `ResponderCara(numero?)` | Respuesta en cara a cara o desempate; `null` = "No está" | R-CAC-04 a 08 |
| `RepetidaCara` | El rival dijo una ya revelada | R-CAC-07 |
| `AsignarControl(equipo)` | El staff asigna el control (solo en modo manual, R-GEN-04) | R-GEN-04 |
| `ElegirPregunta(id)` | Elegir pregunta a mano si se agotaron | R-PRG-03 |
| `YaRepeti` | Arranca los 5 s del turno (no existe en modo manual) | R-CTL-03, R-GEN-04 |
| `Revelar(numero)` | Acierto en un turno | R-CTL-01, R-CTL-08 |
| `MarcarX` | Error en un turno | R-CTL-04, R-CTL-07 |
| `MarcarRepetida` | Repetida en un turno | R-CTL-06 |
| `DarMasTiempo` | +5 s, una vez | R-CAC-03, R-CTL-05 |
| `ResponderRobo(numero?)` | La única respuesta del robo; `null` = falló | R-ROB-04, R-ROB-05 |
| `RepetidaRobo` | Repetida en el robo | R-ROB-03 |
| `ConfirmarReparto(equipo)` | **Corrige** el reparto que ya hizo el servidor: pasa el banco al otro equipo (solo en `FinRonda`; el equipo debe ser distinto del beneficiario actual) | R-BAN-02, D-36 |
| `AjustarMarcador(equipo, puntos, motivo)` | Corrige el marcador de una ronda ya repartida | R-BAN-04 |

| `RevelarRestante(numero)` | El staff muestra en el tablero una respuesta que faltó (vale 0). Solo en `FinRonda` | R-BAN-03, D-38 |
| `RevelarRestantes` | El staff muestra de una vez todas las que faltan. Solo en `FinRonda`, con al menos una por mostrar | R-BAN-03, D-38 |
| `LanzarMoneda` | Sorteo del desempate | R-DES-03 |
| `Pausar`, `Reanudar` | Pausa operativa y salida de cualquier pausa | R-PAU-01 a 05 |
| `Deshacer` | Revierte la última acción del dueño | R-DSH-01 a 04 |
| `TerminarPartida` | Termina a la mitad; también lo manda el servidor a una partida abandonada | R-FIN-02, R-FIN-04 |
| `RelojVencido(timerId, generacion)` | Lo encola el servidor | [ADR 0004](adr/0004-relojes-en-el-servidor.md) |

Rechazos (`CodigoRechazo`): `NoPermitido`, `EstadoInvalido`, `TurnoObsoleto`, `DatosInvalidos`, `PreguntasInsuficientes`. Un rechazo no cambia nada del estado.

Relojes: **R5** (5 s de una respuesta en cara a cara o turno) y **R10** (10 s del robo). Viven en el servidor ([ADR 0004](adr/0004-relojes-en-el-servidor.md)).

## 2. Índice de reglas

Las ❓ del plan quedaron cerradas por D18 (preguntas 8 a 15) y R-CAC-01/02 cambiaron por D19. La columna "Navidad" dice si entra el 24 dic.

### General (R-GEN)

| ID | Regla | Navidad |
|---|---|---|
| R-GEN-01 | Dos equipos. Rondas y multiplicadores configurables; por defecto 4 rondas ×1, ×1, ×2, ×3 | Sí |
| R-GEN-02 | Conducen 1 o 2 personas. En Navidad el presentador es solo lectura | Sí |
| R-GEN-03 | Un solo dueño del control. Cada comando lleva `commandId`, época y `turnoId`/`faseId` | Sí |

### Preparación (R-PRE)

| ID | Regla | Navidad |
|---|---|---|
| R-PRE-01 | La configuración se hace en el admin. En Navidad no hay admin web: entra por archivo (ver [Dudas](#dudas-abiertas), D-01) | Parcial |
| R-PRE-02 | PIN por rol de 4 dígitos; 5 fallos queman el QR | Parcial (ver [08-seguridad.md](08-seguridad.md)) |
| R-PRE-03 | EMPEZAR exige staff conectado y preguntas suficientes: rondas + 2 de reemplazo + 2 de desempate (8 con las 4 rondas por defecto; ver «Por qué son 8» en R-PRE-03) (+5 si hay ronda de dinero). *Resuelta por D18, pregunta 15; corregida por D-14 y D-20* | Sí |

### Preguntas (R-PRG)

| ID | Regla | Navidad |
|---|---|---|
| R-PRG-01 | Entre 3 y 8 respuestas por pregunta, numeradas 1..N de más a menos puntos | Sí |
| R-PRG-02 | Solo se juegan preguntas revisadas. Se apartan al EMPEZAR y ninguna se repite en la partida. *Resuelta por D18, pregunta 15* | Sí |
| R-PRG-03 | Si se agotan las preguntas: pausa y elección manual. El banco se libera solo entre partidas | Sí |

### Cara a cara (R-CAC)

| ID | Regla | Navidad |
|---|---|---|
| R-CAC-01 | Quien gana el botón contesta primero. Los capitanes lo ganan en físico y **el staff marca qué equipo fue** (D19) | Sí |
| R-CAC-02 | Si el staff no sabe quién fue primero, toca "Otra vez" y se repite el duelo con la misma pregunta. Sin ventana de 150 ms ni pantalla de empate (D19) | Sí |
| R-CAC-03 | Cada respuesta tiene un R5, con "Dar más tiempo" (+5 s) una vez. Al vencer, el staff recibe aviso; nada se decide solo | Sí |
| R-CAC-04 | Atajo: si el primero da la respuesta #1, el control es suyo y el rival no contesta | Sí |
| R-CAC-05 | Si el primero no dio la #1, contesta el rival y gana el control la de más puntos | Sí |
| R-CAC-06 | Si el primero falla y el rival acierta, el control es del rival | Sí |
| R-CAC-07 | Si el rival dice una respuesta ya revelada (Repetida), contesta otra vez con sus 5 s. *Resuelta por D18, pregunta 10* | Sí |
| R-CAC-08 | *Reemplazada por R-CAC-13 en la ronda (D-46).* En el **desempate** sigue: si fallan los dos, se repite con la misma pregunta y la siguiente pareja (R-DES-03) | Sí |
| R-CAC-09 | *Reemplazada por R-CAC-13 y R-CAC-14 en la ronda (D-46, D-47).* Ya no hay tope de 3 ciclos ni "el staff elige"; el reemplazo es opcional | No |
| R-CAC-10 | Los aciertos del cara a cara suman al banco; los fallos no cuentan como X | Sí |
| R-CAC-11 | Reiniciar botones (en Navidad es el mismo comando `OtraVez`) | Sí |
| R-CAC-12 | El equipo con el control juega; no puede pasar | Sí |
| R-CAC-13 | **Muerte súbita.** Si el primero falla y el rival también, con la misma pregunta los dos jugadores del duelo alternan una respuesta cada uno (R5 por respuesta, "Dar más tiempo" una vez). La alternancia sigue sin pausa (primero, rival, primero…); el primero en acertar se lleva el control y el banco. Fallar no cuenta como X. Solo en la ronda (el desempate no cambia). *D-46* | Sí |
| R-CAC-14 | **Cambiar la pregunta en la muerte súbita (opcional).** La partida puede configurar `ciclosMuerteSubita` = N (1 a 10). Si nadie acierta tras N ciclos (un ciclo = una respuesta de cada equipo, además del duelo), se rota la pareja y entra una pregunta de reemplazo con botones nuevos (como un cara a cara nuevo). Sin reemplazos, `PreguntasAgotadas` (R-PRG-03). **Por defecto no está configurado: misma pregunta hasta que alguien acierte.** *D-47* | Sí |
| R-CAC-15 | **Aviso de cambio de pregunta en la muerte súbita (por defecto).** Si la partida **no** configura `ciclosMuerteSubita` y pasan 3 ciclos de muerte súbita sin acierto (6 respuestas falladas, además del duelo) y queda algún reemplazo, el staff recibe el modal «¿CAMBIAMOS DE PREGUNTA?» con «SÍ, CAMBIAR PREGUNTA» (`CambiarPreguntaMuerteSubita`: rota la pareja y entra el siguiente reemplazo con botones nuevos) y «SEGUIR CON ESTA» (`SeguirMuerteSubita`: misma pregunta, vuelve a correr R5 y se vuelve a preguntar tras 3 ciclos más). Mientras decide no hay reloj ni se aceptan respuestas. Sin reemplazos no se pregunta y la muerte súbita sigue. Con `ciclosMuerteSubita` configurado manda R-CAC-14 y no hay aviso. *D-52* | Sí |

### Turnos del equipo con el control (R-CTL)

| ID | Regla | Navidad |
|---|---|---|
| R-CTL-01 | Rotación por equipo, continua entre rondas | Sí |
| R-CTL-02 | Equipos de 1 persona o sin integrantes registrados | Sí |
| R-CTL-03 | Corren 5 s desde "Ya repetí" | Sí |
| R-CTL-04 | El aviso por tiempo no marca la X solo | Sí |
| R-CTL-05 | "Dar más tiempo" una vez por turno | Sí |
| R-CTL-06 | Repetida: no hay X y responde otra vez | Sí |
| R-CTL-07 | Con 3 X, robo | Sí |
| R-CTL-08 | Con todas reveladas, la ronda se cierra sola y el servidor da el banco al equipo en control | Sí |

### Robo (R-ROB)

| ID | Regla | Navidad |
|---|---|---|
| R-ROB-01 | Una sola respuesta en 10 s | Sí |
| R-ROB-02 | Sin R5; al vencer el R10, el staff recibe aviso | Sí |
| R-ROB-03 | Una respuesta ya revelada cuenta como Repetida | Sí |
| R-ROB-04 | Si aciertan, la respuesta robada suma al banco y el servidor da el banco al que robó | Sí |
| R-ROB-05 | Si fallan, el servidor da el banco al equipo en control | Sí |

### Banco (R-BAN)

| ID | Regla | Navidad |
|---|---|---|
| R-BAN-01 | Banco = suma de reveladas × multiplicador. Lo calcula el servidor | Sí |
| R-BAN-02 | El servidor reparte el banco al cerrar la ronda; el staff solo puede corregir a quién (mientras sea `FinRonda`) | Sí |
| R-BAN-03 | Al cerrar la ronda el staff muestra las restantes en el tablero (una por una o todas) y valen 0; hasta que estén todas mostradas no se pasa a la siguiente ronda. *Cambia por D-38* | Sí |
| R-BAN-04 | Ajuste de marcador con motivo, en el log, solo en el fin de ronda (o desde el admin, después de Navidad). *Resuelta por D18, pregunta 13* | Sí |

### Desempate (R-DES)

| ID | Regla | Navidad |
|---|---|---|
| R-DES-01 | Un cara a cara con pregunta nueva (la reservada de desempate) | Sí |
| R-DES-02 | Solo decide quién gana, sin sumar puntos | Sí |
| R-DES-03 | Sin acierto, otra pregunta; máximo 2 preguntas y luego sorteo con moneda animada. *Resuelta por D18, pregunta 14* | Sí |

### Ronda de dinero (R-DIN) — después de Navidad (F3)

| ID | Regla |
|---|---|
| R-DIN-01 | Es opcional y no cambia al ganador |
| R-DIN-02 | Juegan 2 integrantes; en un equipo de 1, la misma persona |
| R-DIN-03 | 5 preguntas, 20 s y 25 s, meta de 200 |
| R-DIN-04 | "No está" vale 0 |
| R-DIN-05 | El jugador 2 no puede repetir: si lo hace, 0 y sigue en la misma pregunta |
| R-DIN-06 | Se puede pasar y volver; las pasadas valen 0 |
| R-DIN-07 | Al vencer el tiempo: 0 salvo la gracia de 1.5 s. Termina antes si ya contestó las 5 |
| R-DIN-08 | El premio es texto libre |

### Pausa (R-PAU)

| ID | Regla | Navidad |
|---|---|---|
| R-PAU-01 | Pausa operativa (la pone el dueño) y pausa del sistema (automática o de recuperación, la quita el staff) | Sí |
| R-PAU-02 | Al reanudar: un turno vuelve a esperar "Ya repetí" (en modo manual sigue respondiendo); el robo sigue con lo que quedaba, con mínimo 5 s; en el cara a cara el R5 arranca de nuevo con 5 s completos (D-03). *Resuelta por D18, pregunta 11* | Sí |
| R-PAU-03 | En pausa no hay botones de juego ni Deshacer | Sí |
| R-PAU-04 | Pausa automática si se caen todos los que conducen. En Navidad basta con que se caiga el staff (no hay traspaso) | Sí |
| R-PAU-05 | Pausa recuperada tras un reinicio; ningún reloj se dispara solo | Sí |

### Deshacer (R-DSH)

| ID | Regla | Navidad |
|---|---|---|
| R-DSH-01 | Solo la última acción del dueño, en la ronda abierta. El presentador como dueño también puede (aplica cuando haya traspaso). *Resuelta por D18, pregunta 12* | Sí |
| R-DSH-02 | Nunca después de un evento de reloj, de una corrección de reparto ni de un ajuste de marcador. El cierre automático de la ronda sí se puede deshacer | Sí |
| R-DSH-03 | Cancela los relojes que esa acción inició | Sí |
| R-DSH-04 | Aviso de 3 s en las tres pantallas, sin rehacer | Sí |

### Traspaso de control (R-TRA) — después de Navidad (F1)

| ID | Regla |
|---|---|
| R-TRA-01 | Gracia de 10 s antes de pasar el control al presentador |
| R-TRA-02 | El presentador con controles no puede terminar la partida |
| R-TRA-03 | Lo pendiente pasa intacto |
| R-TRA-04 | "Retomar" solo en un punto seguro: esperando "Ya repetí", botones abiertos, fin de ronda o entre jugadores de la ronda de dinero. Nunca con un reloj o aviso pendiente. *Resuelta por D18, pregunta 8* |
| R-TRA-05 | Los comandos del ex dueño se rechazan |

### Final (R-FIN)

| ID | Regla | Navidad |
|---|---|---|
| R-FIN-01 | Gana quien tenga más puntos; con empate, desempate | Sí |
| R-FIN-02 | Terminar a la mitad deja la partida "Abandonada", fuera del ranking | Sí |
| R-FIN-03 | "Qué sigue" y ranking del evento | No (F3) |
| R-FIN-04 | Una partida sin ningún comando durante 12 horas (configurable) queda "Abandonada" | Sí |

### Salas (R-SAL)

Se construyen en `develop` después de la posada ([ADR 0018](adr/0018-salas-codigos-por-rol-y-cuentas.md)). En pantalla la sala se llama «juego».

| ID | Regla | Navidad |
|---|---|---|
| R-SAL-01 | Cada cuenta tiene como máximo una sala abierta; pedir otra devuelve la abierta | No |
| R-SAL-02 | Cada sala tiene un código de árbitro y uno de presentador, de 6 caracteres sin `0 O 1 I L`, distintos entre las salas abiertas | No |
| R-SAL-03 | Un código solo sirve con la sala abierta; generar otro anula el anterior y sus sesiones | No |
| R-SAL-04 | El código se puede escribir en minúsculas, con espacios o guiones | No |
| R-SAL-05 | Escribir un código abre la sesión de esa sala con su rol; 10 fallos en 1 minuto desde la misma IP bloquean | No |
| R-SAL-06 | Cada partida es de su sala: otra sala, el PIN de casa o alguien sin sesión no la ven ni la tocan | No |
| R-SAL-07 | El banco de preguntas y la música solo los cambia el árbitro del servidor (PIN), no el de una sala | No |
| R-SAL-08 | Quien entra con el PIN del árbitro puede repartir códigos: abren las partidas de casa, sin permiso para invitar ni para editar preguntas | No |
| R-SAL-09 | Desde cualquier pantalla se puede volver a la portada. Árbitro y presentador confirman, cierran la sesión de ese aparato y la partida sigue; el PIN tiene «Volver»; en el proyector el botón solo aparece al haber movimiento y se oculta solo | No |
| R-SAL-10 | La pantalla grande pide un número de 4 dígitos (y un token para el QR): vence en 5 minutos, sirve una vez y solo lo confirma un árbitro. La pantalla queda viendo el juego de ese árbitro, sin mandar nada; 10 números fallidos en 1 minuto bloquean | No |
| R-SAL-11 | El árbitro ve el estado de la pantalla grande: «en vivo» si está conectada y, ya en juego, un icono rojo que lleva a conectarla si se perdió. Con ella conectada no se ofrece conectar; antes de la primera partida vale lo que ese celular conectó | No |
| R-SAL-12 | La pantalla vinculada sigue a su árbitro: si se queda sin ninguno 10 s muestra «Esperando al árbitro…», conserva el juego y ofrece un número para conectar otro celular; si el árbitro que la conectó toca «Salir», se desvincula y pide otro número | No |
| R-SAL-13 | En cada sala hay un solo árbitro y un solo presentador (con código de sala o de cuenta; el PIN de casa queda fuera por ahora). Quien llega a un rol ocupado pide entrar: al que está se le avisa y puede «No permitir» o «Dejar entrar»; si no responde en 15 s entra el nuevo y el anterior sale avisado. El mismo celular que reconecta o recarga (misma instancia) entra sin preguntar. Si el que ocupa el rol se cae y nadie esperaba, su lugar queda guardado para su celular 30 s (`Juego__GraciaDeTitularSegundos`): si vuelve entra sin preguntar y otro celular espera a que acabe ese rato (si el de antes vuelve, el otro se queda fuera); pasado el rato el rol queda libre. Si ya había alguien esperando, entra de inmediato. Cambiar el código corta también a quien esperaba. Quien deja de ser titular no puede mandar comandos desde ese instante, aunque su conexión tarde unos 300 ms en cortarse (el comando se rechaza como «Este celular ya no es el árbitro» antes de tocar la partida). La pantalla grande no cuenta aquí. | Pendiente de las partes: límites de peticiones |
| R-SAL-14 | **Tomar el control (dueño).** El dueño de la cuenta (quien organizó la sala con su correo) toma el árbitro o el presentador sin permiso del titular. El servidor lo comprueba en cada llamada: la cookie trae la cuenta, la cuenta sigue vigente y es la anfitriona de esa sala abierta; un invitado con código, el PIN de casa o una cuenta ajena reciben `NoEsDueno`. Quien ocupaba el rol sale avisado (`Desplazado` con motivo `Organizador`) y se corta; si alguien esperaba entrar, su espera termina con `Desplazada` (no cuenta como «no») o con `Permitida` si era el propio dueño; si el titular estaba en su gracia de 30 s, pierde su lugar. El celular desalojado no puede volver a pedir entrar mientras el dueño conserve el puesto (conectado o en su gracia): recibe `Desalojado` y solo puede salir; cuando el dueño se va, pide entrar como cualquiera. Tope de 3 tomas por sala y rol por minuto; cada toma queda en el registro. Si el dueño ya es el titular desde otra pestaña de su celular, solo se corta la anterior en silencio. Para tomar el presentador el dueño entra con una cookie de presentador (`/api/cuentas/sala/entrar?rol=presentador`). Un árbitro desplazado que toca «Salir» solo cierra su propia cookie: la pantalla grande que vinculó sigue con el juego. La pausa del reloj al tomar con partida en curso queda aplazada (se revisará con los relojes) | No |
| R-SAL-15 | **Una sola pantalla grande por sala (con código de sala o de cuenta; el PIN de casa y las salas sin cuenta quedan fuera).** La pantalla que se abre después reemplaza a la anterior: a la anterior se le avisa (`Desplazado`, motivo `Pantalla`) y 300 ms después se corta; no vuelve a entrar sola (así dos teles no se pelean el lugar) y muestra «Otra pantalla se abrió en esta sala» con el botón «USAR ESTA PANTALLA» para recuperarla. No toca al árbitro ni al presentador ni a las pantallas de otras salas. Con esto desaparece la invitación «Otro árbitro · te ayuda»: en la pantalla de invitar solo se manda el código del presentador | No |
| R-SAL-16 | **No molestar 10 min.** El árbitro activa el interruptor «No molestar 10 min» en «Más acciones», grupo «Avisos»; el presentador, con la campana tachada de su cabecera, que abre la hoja «Avisos» (Figma 22 · L1, L2, L2b), y mientras está activo ve el chip «NO MOLESTAR · 9:42» (o el enlace del mismo nombre en el aviso «¿Dejar entrar a otro celular?», que además contesta «No permitir» a ese pedido). Mientras dura (`Juego__NoMolestarSegundos`, 600), quien pide entrar a ese rol recibe `NoAtiende` con la hora en que termina y ve «Ahorita no atiende» con «Pedir otra vez» apagado hasta entonces; al titular no le llega ningún aviso. Es por rol (el del árbitro no afecta al presentador), el dueño de la cuenta y la administración siguen pudiendo tomar el control, y se reinicia si el titular sale o recarga (otra conexión). La barra del árbitro muestra el chip «NO MOLESTAR · 9:42» mientras esté activo. No cuenta para el límite de «no» seguidos | No |
| R-ADM-01 | **Roles de administración.** Una cuenta puede ser `ninguno`, `admin` o `superadmin` (solo uno). El rol vive en la base de datos y se consulta en cada petición a `/api/admin`: la cookie solo dice qué cuenta es, nunca qué puede hacer. Sin rol, el servidor contesta 403 aunque la pantalla esté oculta. | Se hace después de la posada |
| R-ADM-02 | **Superadmin al arrancar.** El correo sale de `Juego__CorreoSuperadmin`. Si todavía no hay superadmin: una cuenta confirmada con ese correo recibe el rol sin correo; si no existe (o nunca se confirmó) se deja con una contraseña temporal de 24 horas que se manda a ese correo, y si el correo no sale se deshace para reintentar en el próximo arranque. Con la temporal no hay sesión: solo se puede cambiar por una propia (`/contrasena-temporal`). Reiniciar no repite nada. | Se hace después de la posada |
| R-ADM-03 | **Las preguntas son de los admin.** `/api/preguntas` (ver, crear, editar, eliminar, importar, exportar, ordenar y revolver) solo se abre con una cuenta admin o superadmin. El PIN de staff y los árbitros de una sala ya no las alcanzan (`403`), y Nueva partida ya no muestra el enlace «Preguntas». Los admin llegan desde su menú (pantallas J3 y J6, en un PR del cliente). La música sigue con el PIN. | Se hace después de la posada |
| R-ADM-04 | **Entrada y menú de admin (celular).** Con la contraseña temporal, `/entrar` manda a `/cuenta/temporal` (J2): sin sesión hasta guardar una propia (con las reglas de siempre, repetida y distinta de la temporal), y de ahí a la sala como cualquier cuenta. Si la cuenta es admin o superadmin, Nueva partida muestra el botón ADMIN (solo si entró con su cuenta) y su menú (J3): Preguntas, y Usuarios, Sesiones activas y Mi cuenta como «pronto». `/staff/preguntas` pide rol: quien fuerce la URL sin tenerlo, o sin sesión, vuelve a la portada. El botón solo evita enseñar lo que no se puede usar; el servidor decide. | Se hace después de la posada |
| R-ADM-05 | **Cada conexión sabe de quién es.** El hub recuerda, por conexión abierta de una sala, su rol, de qué cuenta es (null si entró con un código) y desde cuándo. Con eso la administración puede listar quién está conectado en una sala y cortar todas las conexiones de una cuenta (por ejemplo al eliminarla). Vive en memoria: al reiniciar el servidor todos se reconectan. | Se hace después de la posada |
| R-ADM-06 | **Auditoría.** Cada acción de administración (dar o quitar rol, eliminar o editar una cuenta, tomar el control o cerrar una sala, terminar una partida…) se anota con quién la hizo (id y correo de ese momento), qué, sobre quién y cuándo. Solo se agregan filas: ningún código edita ni borra. La lee solo el superadmin (`GET /api/admin/auditoria`, lo más nuevo primero, con `antes` y `cuantas` hasta 100). | Se hace después de la posada |
| R-ADM-10 | **Pantalla Usuarios.** Los admin ven la lista de cuentas (con buscador por nombre o correo, paginada) y, por cada una, si tiene una partida en curso. Pueden editar el nombre, dar o quitar el rol de admin (solo `ninguno` ↔ `admin`: el superadmin no se crea ni se transfiere desde aquí) y eliminar la cuenta. **Un admin sí administra a otro admin; nadie administra al superadmin** (`403` en cada operación, su fila va con candado) **ni a sí mismo desde Usuarios** (`409`: para eso está «Mi cuenta»; la cuenta propia no se elimina en esta etapa). Eliminar cierra su sala abierta, corta sus conexiones y su cookie deja de valer porque la cuenta ya no existe; sus partidas quedan en el historial. | Se hace después de la posada |
| R-ADM-11 | **Contraseña de confirmación.** Dar o quitar rol, eliminar una cuenta, cambiar un correo (ajeno o propio) y cambiar la propia contraseña piden la contraseña actual de QUIEN ACTÚA en el cuerpo de la petición; el servidor la verifica (`400 contrasena` si no es). Máximo 5 fallos cada 10 minutos por cuenta que actúa (`429`): una cookie robada no sirve para adivinarla. Toda acción de administración se anota en la auditoría (`dar-rol`, `quitar-rol`, `editar-cuenta`, `cambiar-correo`, `eliminar-cuenta`, `cambiar-contrasena`). | Se hace después de la posada |
| R-ADM-12 | **Mi cuenta.** Quien tiene sesión de cuenta (con o sin rol; también el superadmin) cambia su nombre, su correo y su contraseña desde el mismo modal que usa el admin para editar a otros. Nunca toca otra cuenta: la cuenta sale siempre de la sesión. Al cambiar la contraseña las demás sesiones de la cuenta dejan de valer y la actual se renueva. | Se hace después de la posada |
| R-ADM-13 | **Cambiar el correo.** El código de 6 dígitos (vence en 15 minutos, 5 intentos, el mismo mecanismo de confirmar y recuperar) se manda al correo NUEVO y se guarda junto con él; el cambio vale al confirmarlo, cambia también el usuario de entrada y, si lo hizo un admin sobre otra cuenta, cierra las sesiones de esa cuenta y corta sus conexiones abiertas; también borra los códigos pendientes que ya habían salido (p. ej. uno de recuperar contraseña mandado al correo viejo). **El correo de un admin solo lo cambia él mismo (en «Mi cuenta») o el superadmin**: otro admin recibe `403 { error: "solo-superadmin" }`, porque con el correo se recupera la contraseña y sería quedarse con su cuenta. Si el correo nuevo ya tiene cuenta no se cambia: al admin se le dice «ya está en uso» (`409`), pero en «Mi cuenta» la respuesta es idéntica a la de un correo libre (no se revela a un tercero si un correo existe). | Se hace después de la posada |
| R-ADM-14 | **Quitar el rol corta todo.** Al quitarle el rol a una cuenta se cierran sus sesiones (la cookie de «tomar el control» incluida) y se cortan todas sus conexiones: las de espectador y las de árbitro o presentador que tomó en salas ajenas. Si el cambio no se guarda (otro cambio a la vez, Identity lo rechaza) la respuesta es `409 { error: "no-se-guardo" }`, no `204`: no se corta ni se audita nada. | Se hace después de la posada |
| R-ADM-20 | **Sesiones activas (lista y detalle).** La administración ve las salas **en línea** (con al menos un celular o pantalla conectado), con buscador por nombre de sala o por dueño (nombre o correo) y «Tu sala» primero (`GET /api/admin/sesiones?buscar=`). El detalle (`GET /api/admin/sesiones/{salaId}`) dice quién está conectado (árbitro, presentador, pantalla grande), con qué cuenta (o invitado), desde cuándo, cuántos espectadores hay y cuál es la partida en curso. La lista y el detalle nunca traen códigos de sala ni PIN. La sala de casa (PIN) no se administra aquí (`404`). El rol de administración se lee de la base de datos en cada petición: sin sesión `401`; sin rol, invitado con código, PIN de casa o cuenta sin rol `403`. | Se hace después de la posada |
| R-ADM-21 | **Acciones que piden la contraseña.** «Terminar partida» y «Cerrar sala» llevan en el cuerpo `{ contrasena }`: la contraseña **actual de quien actúa** (no la del dueño de la sala). Si falta o es mala, `400 { error: "contrasena" }` y no pasa nada; es el mismo límite de las demás acciones sensibles (R-ADM-11: 5 intentos cada 10 minutos, después `429`) y no gasta el bloqueo de Identity del login. Las demás acciones no la piden. | Se hace después de la posada |
| R-ADM-22 | **Tomar el control (admin).** Cualquier cuenta con rol admin o superadmin puede tomar el árbitro o el presentador de cualquier sala abierta con las reglas de R-SAL-14 (el titular sale con `Desplazado` motivo `Organizador`, tope de 3 por minuto). `POST /api/admin/sesiones/{salaId}/tomar?rol=` cambia la cookie por una de árbitro o presentador de esa sala que conserva la marca de la cuenta; después el cliente llama a `TomarControl` en el hub, y el servidor vuelve a leer el rol en la base de datos en esa llamada (quien ya lo perdió recibe `NoEsDueno`). La cookie es una sola: al tomar otra sala se cortan las conexiones que esa cuenta tenía en las demás (su propia sala se queda sin árbitro mientras esté ahí; el cliente se lo avisa antes). | Se hace después de la posada |
| R-ADM-23 | **Cambiar códigos y desconectar.** `cambiar-codigos` (`{ rol: "arbitro" \| "presentador" }`, sin rol: ambos) genera otro código, invalida el anterior y corta las conexiones de ese rol (R-SAL-03); la respuesta no trae los códigos. `desconectar` (mismo cuerpo) corta los celulares y pantallas conectados sin cambiar códigos: pueden volver a entrar. Ninguna toca a los espectadores. | Se hace después de la posada |
| R-ADM-24 | **Terminar partida y cerrar sala.** `terminar-partida` termina la partida en curso (queda Abandonada, R-FIN-02) y conserva la sala; sin partida en curso, `409 { error: "sin-partida" }`; si había partida pero no aceptó terminar, `409 { error: "no-se-pudo" }`. `cerrar` termina la partida en curso, cierra la sala (sus códigos quedan libres y su dueño puede abrir otra), corta a todos —celulares, pantallas y espectadores— y devuelve cuántas conexiones cortó. Si una partida no acepta terminar, cerrar sigue adelante (una sala atascada se tiene que poder cerrar) y lo anota en la auditoría. Los dos textos de confirmación del cliente son distintos y el de cerrar muestra ese contador. | Se hace después de la posada |
| R-ADM-25 | **Espectador (solo lectura).** El método de hub `Espiar(salaId)` deja a la administración mirar las tres vistas (tablero, árbitro, presentador) de la partida en curso de una sala. El rol se lee de la base de datos en **cada** llamada. El espectador **no** cuenta como árbitro, presentador ni pantalla: no ocupa un lugar, no afecta la pausa automática (R-PAU-04) ni a los titulares, no sale en las conexiones de la sala y no puede mandar comandos ni unirse (`NoPermitido`). Al terminar la partida no se corta: sigue recibiendo la vista final. Al quitarle el rol a la cuenta, `ConexionesDeSala.CortarDeCuenta` corta también sus conexiones de espectador. Si el titular se desconecta, el cliente lo ve en el detalle y a los 15 s ofrece «Tomar su lugar». | Se hace después de la posada |
| R-ADM-26 | **Auditoría de sesiones.** Cada acción queda anotada: `espiar` (al empezar a mirar una sala), `tomar-control`, `cambiar-codigos`, `desconectar`, `terminar-partida` y `cerrar-sala`, con la sala como objetivo. | Se hace después de la posada |
| R-ADM-27 | **La sala del superadmin no se administra.** Nadie administra al superadmin, y eso incluye su sala: para los demás admin no sale en «Sesiones activas» y mirarla (`Espiar`), tomar el control, cambiar códigos, desconectar, terminar la partida o cerrarla dan `403 { error: "superadmin" }`. Solo el propio superadmin puede hacerlo en su sala. | Se hace después de la posada |
| R-ADM-28 | **Eliminar mi cuenta.** Quien tiene sesión de cuenta, con o sin rol, puede eliminar su propia cuenta desde «Mi cuenta» (zona «Eliminar mi cuenta» al fondo; página `/cuenta/mi-cuenta` para quien no es admin, a la que lleva la pastilla «MI CUENTA» de la cabecera del árbitro en lugar de «ADMIN», Figma 22 · K4). La confirmación «¿Eliminar tu cuenta?» dice qué se borra (cuenta, sala y partidas), avisa si hay una partida en curso (se termina) y pide su contraseña. Se borra igual que cuando la administración elimina una cuenta (R-ADM-10). Al terminar se cierra la sesión, sale el aviso «Cuenta eliminada» unos 4 segundos y se vuelve a «Entrar» sin importar desde dónde se eliminó. El superadmin no puede (R-ADM-27). De una cuenta normal no queda rastro en la auditoría; de un admin queda `eliminar-cuenta-propia` con su correo | No |
| R-DAT-01 | **Las partidas se borran solas.** Cada 6 horas el servidor borra, con todo su historial de eventos, las partidas **de una sala** que ya terminaron (o quedaron abandonadas) y no tienen ningún evento desde hace `Juego__RetencionPartidasDias` (30). `0` lo apaga. Nunca toca una partida en curso ni las del modo en casa. Es lo que prometen los términos y la privacidad («Partidas: 30 días después de su última actividad») | No |
| R-DAT-02 | **Las cuentas inactivas se borran, con aviso.** Cada inicio de sesión guarda la fecha de último acceso y cancela cualquier aviso. A las cuentas **sin rol de administración** y con el correo confirmado que llevan `Juego__RetencionCuentasDias` (365) sin entrar, el servidor les manda un correo con `Juego__AvisoDeBorradoCuentasDias` (30) días de anticipación («tu cuenta se borrará el …; entra para conservarla»). Si pasa ese plazo sin que entren, la cuenta se borra igual que cuando la administración la elimina (se cierra su sala, se terminan sus partidas) y queda en la auditoría como `borrar-cuenta-inactiva` sin actor. Las cuentas de antes de esta regla no traen fecha: la primera revisión les pone la de ese día. Nunca se borra a un `admin` ni al `superadmin`. `0` lo apaga | No |
| R-DAT-03 | **Las cuentas sin confirmar no se acumulan.** Una cuenta que no confirma su correo en `Juego__RetencionSinConfirmarHoras` (48 h) se borra sola; volver a registrarse con ese correo reinicia el plazo. Además, los correos de cuenta (registro, reenvío y «olvidé mi contraseña») tienen un tope global por hora (`Juego__CorreosMaxPorHora`, 100) sumando a todos los visitantes, aparte de los límites por IP y por dirección: pasado el tope responde 429 con `Retry-After` | No |

## 3. Partida de ejemplo

Todos los escenarios parten de esto, salvo que digan otra cosa.

- **Equipo A, Los Tamaleros:** Luis (capitán), Ana, Beto.
- **Equipo B, Las Pozoleras:** Carmen (capitana), Diana, Elena.
- Conducen 2: staff y presentador (solo lectura).
- 4 rondas, multiplicadores ×1, ×1, ×2, ×3.
- Banco de preguntas: P1 a P7, todas revisadas. Al EMPEZAR se reservan P1–P4 (rondas), P5–P6 (reemplazo) y P7 (desempate).
- **P1:** "Nombra algo que se come en una posada mexicana".

| # | Respuesta | Puntos |
|---|---|---|
| 1 | TAMALES | 30 |
| 2 | PONCHE | 24 |
| 3 | BUÑUELOS | 16 |
| 4 | POZOLE | 12 |
| 5 | BOLO/AGUINALDO | 10 |
| 6 | ROMERITOS | 8 |

- Por defecto: ronda 1 (×1) con P1, marcador A 0 – B 0, banco 0, X 0. Los comandos los manda el staff con `commandId` nuevo, época vigente y `turnoId` vigente. `t` es el tiempo del `FakeTimeProvider` en segundos.

## 4. Escenarios de la versión Navidad

Cada viñeta "Entonces" es una aserción. Lo que no se menciona no cambia.

### R-GEN-01 · Rondas y multiplicadores

- **Dado** la configuración por defecto y la ronda 3 (×2) con A en control y banco 0
- **Cuando** el staff manda `Revelar(1)` (TAMALES)
- **Entonces** banco = 60 (30 × 2).

- **Dado** una configuración de 3 rondas con ×1, ×2, ×3 y la ronda 3 cerrada y repartida con marcador A 150 – B 90
- **Cuando** el staff manda `SiguienteRonda`
- **Entonces** no se abre una ronda 4: la partida pasa a `Terminada` con ganador A (R-FIN-01).

### R-GEN-02 · Quién conduce

- **Dado** conducen 1 y solo el staff está conectado (sin presentador)
- **Cuando** el staff manda `EmpezarPartida`
- **Entonces** se acepta.

- **Dado** conducen 2 y el presentador conectado, en `Control`
- **Cuando** el presentador manda `Revelar(2)`
- **Entonces** rechazo `NoPermitido`; PONCHE sigue oculta y el banco no cambia.

### R-GEN-03 · Un dueño, `commandId`, época y `turnoId`

- **Dado** `Control` de A con R5 corriendo y X 0
- **Cuando** llegan dos `MarcarX` con el mismo `commandId`
- **Entonces** X = 1 (una sola), y la segunda respuesta es idéntica a la primera.

- **Dado** el `turnoId` vigente es 42
- **Cuando** el staff manda `MarcarX` con `turnoId` 41
- **Entonces** rechazo `TurnoObsoleto`; X no cambia.

- **Dado** cualquier estado de juego
- **Cuando** el tablero manda `MarcarPrimero(A)`
- **Entonces** rechazo `NoPermitido`.

- **Dado** un comando con una época distinta a la vigente
- **Cuando** llega
- **Entonces** se rechaza y no cambia nada (código en `06-contratos.md`).

- **Dado** un R5 cancelado (generación 3) y uno nuevo (generación 4)
- **Cuando** llega `RelojVencido(R5, 3)`
- **Entonces** se descarta: no hay aviso ni cambio de estado.

### R-PRE-03 · Requisitos para EMPEZAR

- **Dado** staff conectado y solo 6 preguntas revisadas
- **Cuando** el staff manda `EmpezarPartida`
- **Entonces** rechazo `PreguntasInsuficientes` (hacen falta 4 + 2 + 2 = 8); la partida sigue en `Emparejando`.

- **Dado** staff conectado y 7 preguntas revisadas
- **Cuando** el staff manda `EmpezarPartida`
- **Entonces** rechazo `PreguntasInsuficientes` ("Hacen falta 8 preguntas y hay 7"): con 7 todavía falta una de desempate.

- **Dado** staff conectado y 9 preguntas revisadas (P1–P9)
- **Cuando** el staff manda `EmpezarPartida`
- **Entonces** se reservan 8: P1–P4 de ronda, P5–P6 de reemplazo y P7–P8 de desempate; solo P9 queda libre; estado `Reglas`; ronda 0; marcador 0 – 0.

**Por qué son 8** (`MotorPartida.Empezar`: `rondas + PreguntasDeReemplazo + PreguntasDeDesempate`). Todas se apartan al EMPEZAR para que, una vez en marcha, el juego nunca se quede sin pregunta ni repita una ya usada:

| Cuántas | Para qué | De dónde sale la regla |
|---|---|---|
| 4 | Una por ronda: son tantas como multiplicadores de la partida (por defecto 1, 1, 2 y 3) | R-GEN-01 |
| 2 | Reemplazos: solo entran si la partida configura `ciclosMuerteSubita` y nadie acierta en la muerte súbita (R-CAC-14). Por defecto solo se gastan si el staff acepta el aviso de R-CAC-15; se reservan igual | R-CAC-14, D-46, D-47 |
| 2 | Desempate: la primera decide el empate; si fallan los dos tres veces seguidas (tope de 3 ciclos) entra la segunda, y si también llega al tope se sortea con moneda. Por eso son como máximo 2 | R-DES-03, D-14, D-20 |

Si la partida tiene otro número de rondas, la cuenta es rondas + 2 + 2. La ronda de dinero (R-DIN) suma sus propias preguntas aparte.

### R-PRG-01 · 3 a 8 respuestas

- **Dado** un CSV con P1 (6 respuestas), una pregunta con 2 y otra con 9
- **Cuando** se carga
- **Entonces** P1 se acepta con números 1..6 ordenados por puntos (TAMALES = 1, ROMERITOS = 6); las otras dos se rechazan con `DatosInvalidos` indicando la línea.

### R-PRG-02 · Revisadas y sin repetir

- **Dado** 6 preguntas revisadas y P8 sin revisar
- **Cuando** el staff manda `EmpezarPartida`
- **Entonces** rechazo `PreguntasInsuficientes`: P8 no cuenta.

- **Dado** P1 jugada en la ronda 1 y la ronda 2 con `ciclosMuerteSubita` configurado y cumplido sin acierto (R-CAC-14)
- **Cuando** se pide pregunta de reemplazo
- **Entonces** sale P5, nunca P1 ni otra ya usada en la partida.

### R-PRG-03 · Preguntas agotadas

- **Dado** ronda 3 con `ciclosMuerteSubita` configurado (R-CAC-14), P5 y P6 ya usadas como reemplazo, y P3 en muerte súbita
- **Cuando** se cumplen los ciclos sin acierto
- **Entonces** estado `PreguntasAgotadas` (pausa, sin relojes); el staff ve las revisadas no usadas en la partida (solo P9: P7 y P8 siguen reservadas para el desempate).

- **Dado** `PreguntasAgotadas`
- **Cuando** el staff manda `ElegirPregunta(P9)`
- **Entonces** cara a cara con P9, ciclo 1, `BotonesAbiertos`; P9 queda usada en esta partida.

- **Dado** la partida terminó (o se abandonó) con P1–P8 usadas
- **Cuando** se crea otra partida con orden aleatorio (D-43)
- **Entonces** P9 y las que menos han salido van primero; si todas ya salieron, el banco se vuelve a barajar entero. Con el orden aleatorio apagado la partida usa el orden de la lista y no salta ninguna.

### R-CAC-01 · El staff marca quién fue primero

- **Dado** `BotonesAbiertos`, ciclo 1, pareja Luis vs Carmen, pregunta oculta en el tablero
- **Cuando** el staff manda `MarcarPrimero(A)` en `t = 0`
- **Entonces** estado `Responde1` de A (Luis); el tablero ilumina a A (la pregunta solo se ve si el staff la mostró con el ojo, D-45); arranca R5 (vence en `t = 5`); sube el `turnoId`.

### R-CAC-02 · "Otra vez"

- **Dado** `BotonesAbiertos`, ciclo 1, Luis vs Carmen
- **Cuando** el staff manda `OtraVez`
- **Entonces** sigue `BotonesAbiertos` con P1, ciclo 1 y la misma pareja; banco 0, X 0, sin reloj; el tablero muestra "¡Otra vez!".

### R-CAC-03 · R5 del cara a cara

- **Dado** `MarcarPrimero(A)` en `t = 0`
- **Cuando** el tiempo llega a `t = 5`
- **Entonces** `RelojVencido` → el staff recibe el aviso "No está / Dar más tiempo"; el estado sigue en `Responde1` de A; nada se decide solo.

- **Dado** ese aviso en `t = 5`
- **Cuando** el staff manda `DarMasTiempo` en `t = 6`
- **Entonces** nuevo R5 que vence en `t = 11`.

- **Dado** ya se usó `DarMasTiempo` en esa respuesta y volvió a vencer
- **Cuando** el staff manda `DarMasTiempo`
- **Entonces** rechazo `EstadoInvalido`.

### R-CAC-04 · Atajo de la #1

- **Dado** `Responde1` de A
- **Cuando** el staff manda `ResponderCara(1)` (TAMALES)
- **Entonces** TAMALES revelada; banco 30; control A; B no contesta; R5 cancelado; estado `Control` / `EsperaYaRepeti`.

### R-CAC-05 · Contesta el rival y gana la de más puntos

- **Dado** `Responde1` de A
- **Cuando** el staff manda `ResponderCara(3)` (BUÑUELOS)
- **Entonces** banco 16; estado `Responde2` de B (Carmen); R5 nuevo para B.

- **Dado** lo anterior
- **Cuando** el staff manda `ResponderCara(2)` (PONCHE)
- **Entonces** banco 40; control B (24 > 16); estado `Control` de B.

- Variante: B dice POZOLE → banco 28, control A (16 > 12).
- Variante: B "No está" (`ResponderCara(null)`) → banco 16, control A; X sigue en 0.

### R-CAC-06 · Falla el primero, acierta el rival

- **Dado** `Responde1` de A
- **Cuando** el staff manda `ResponderCara(null)` y luego `ResponderCara(6)` (ROMERITOS) para B
- **Entonces** banco 8; control B; X 0.

### R-CAC-07 · Repetida del rival

- **Dado** A reveló BUÑUELOS (banco 16) y `Responde2` de B con R5 en 2 s restantes
- **Cuando** el staff manda `RepetidaCara` (Carmen dijo BUÑUELOS)
- **Entonces** banco 16; X 0; sigue `Responde2` de B; R5 reinicia en 5 s con nueva generación (ver D-04).

### R-CAC-08 / R-CAC-09 · Sustituidas por la muerte súbita (D-46)

En la ronda ya no hay ciclos ni tope: ver R-CAC-13. La pregunta de reemplazo solo entra si se configura R-CAC-14. En el desempate siguen los ciclos (R-DES-03).

### R-CAC-13 · Muerte súbita

- **Dado** ronda 1 con P1, Luis (A) fue primero y dijo "No está", y `Responde2` de B
- **Cuando** el staff manda `ResponderCara(null)` (Carmen tampoco)
- **Entonces** estado `MuerteSubita`; sigue P1; habla A (Luis, otra vez) con R5; banco 0; X 0.

- **Dado** `MuerteSubita` con A hablando
- **Cuando** el staff manda `ResponderCara(null)`
- **Entonces** habla B (Carmen) con R5 nuevo; así se alternan (A, B, A, B…) hasta que alguien acierte.

- **Dado** `MuerteSubita` con B hablando
- **Cuando** el staff manda `ResponderCara(3)`
- **Entonces** la respuesta se revela y suma al banco; control B; estado `Control`; la fila del cara a cara avanza una vez (D-27).

- **Dado** `MuerteSubita` con el R5 vencido
- **Cuando** el staff manda `DarMasTiempo`
- **Entonces** +5 s para el mismo equipo (una vez por respuesta). `MarcarPrimero` y `OtraVez` se rechazan.

### R-CAC-10 · Aciertos al banco, fallos sin X

- **Dado** ronda 3 (×2), A dijo BUÑUELOS y B dijo PONCHE
- **Cuando** se resuelve el cara a cara
- **Entonces** banco 80 ((16 + 24) × 2); X 0.

- **Dado** A "No está" en el cara a cara
- **Entonces** X sigue en 0.

### R-CAC-11 · Reiniciar botones

- **Dado** el staff marcó A por error: `Responde1` de A, R5 corriendo, nada resuelto
- **Cuando** el staff mantiene pulsado "reiniciar" (`OtraVez`)
- **Entonces** R5 cancelado; `BotonesAbiertos`; mismo ciclo y misma pareja.

- **Dado** A ya contestó (BUÑUELOS revelada)
- **Cuando** el staff manda `OtraVez`
- **Entonces** rechazo `EstadoInvalido`.

### R-CAC-12 · El que gana el control juega

- **Dado** B ganó el control
- **Entonces** estado `Control` de B en `EsperaYaRepeti`; no existe comando para pasar.

### R-CTL-01 · Rotación continua

- **Dado** ronda 1, `Control` de A, siguiente jugador de A = Luis
- **Cuando** Luis acierta (`Revelar`), Ana recibe X (`MarcarX`) y Beto acierta
- **Entonces** los turnos son Luis → Ana → Beto → Luis; el puntero avanza solo con `Revelar` o `MarcarX`.

- **Dado** la ronda 1 terminó con el puntero de A en Ana
- **Cuando** A vuelve a tener el control en la ronda 3
- **Entonces** el primer turno es de Ana.

### R-CTL-02 · Equipos de 1 o sin integrantes

- **Dado** A con integrantes [Luis]
- **Entonces** todos los turnos de A son de Luis.

- **Dado** A sin integrantes registrados
- **Entonces** el tablero dice "Responde: Los Tamaleros", sin nombre de jugador.

### R-CTL-03 · 5 s desde "Ya repetí"

- **Dado** `EsperaYaRepeti` de Ana
- **Cuando** pasan 60 s sin comandos
- **Entonces** no hay reloj ni aviso.

- **Dado** `EsperaYaRepeti` de Ana
- **Cuando** el staff manda `YaRepeti` en `t = 0`
- **Entonces** `Reloj5s`; R5 vence en `t = 5`.

### R-CTL-04 · El aviso no marca la X solo

- **Dado** `Reloj5s` de Ana con X 1
- **Cuando** R5 vence
- **Entonces** `AvisoTiempo`; X sigue en 1; el staff ve "Dar más tiempo" y "Sí, marcar X"; el tablero muestra 0:00.

- **Dado** `AvisoTiempo`
- **Cuando** el staff manda `MarcarX`
- **Entonces** X = 2; turno de Beto en `EsperaYaRepeti`.

- **Dado** `Reloj5s` con 3 s restantes
- **Cuando** el staff manda `MarcarX`
- **Entonces** se acepta (X antes del cero) y R5 se cancela.

### R-CTL-05 · "Dar más tiempo" una vez por turno

- **Dado** `AvisoTiempo` de Ana en `t = 5`
- **Cuando** el staff manda `DarMasTiempo` en `t = 6`
- **Entonces** `Reloj5s`; R5 vence en `t = 11`.

- **Dado** volvió a vencer en el mismo turno
- **Cuando** el staff manda `DarMasTiempo`
- **Entonces** rechazo `EstadoInvalido`. En el turno de Beto vuelve a estar disponible.

### R-CTL-06 · Repetida en un turno

- **Dado** TAMALES revelada, `Reloj5s` de Ana con 2 s, X 1
- **Cuando** el staff manda `MarcarRepetida` (Ana dijo TAMALES)
- **Entonces** X 1; banco sin cambio; sigue el turno de Ana; R5 reinicia en 5 s.

### R-CTL-07 · Tercera X, robo

- **Dado** `Control` de A, banco 70 (TAMALES, PONCHE, BUÑUELOS), X 2, `Reloj5s` de Beto
- **Cuando** el staff manda `MarcarX` en `t = 0`
- **Entonces** X = 3; R5 cancelado; estado `Robo` de B; R10 vence en `t = 10`; banco 70.

### R-CTL-08 · Todas reveladas

- **Dado** `Control` de A, reveladas 1 a 5 (banco 92), X 2
- **Cuando** el staff manda `Revelar(6)` (ROMERITOS)
- **Entonces** banco 100; R5 cancelado; la ronda se cierra sola: estado `FinRonda`, marcador 100 – 0 (el servidor dio el banco a A); no hay robo (R-BAN-02, R-BAN-03).

### R-ROB-01 · Una respuesta en 10 s

- **Dado** `Robo` de B con R10 corriendo
- **Cuando** el staff manda `ResponderRobo(4)` y luego otro `ResponderRobo(5)`
- **Entonces** el primero se acepta; el segundo se rechaza con `EstadoInvalido` (ya es `FinRonda`).

### R-ROB-02 · Sin R5; aviso al vencer

- **Dado** `Robo` de B, R10 desde `t = 0`
- **Cuando** llega `t = 10`
- **Entonces** `AvisoRobo`: el staff ve "Acertó / Falló"; nada se decide solo; banco 70.

- **Dado** `Robo` o `AvisoRobo`
- **Cuando** el staff manda `DarMasTiempo` o `YaRepeti`
- **Entonces** rechazo `EstadoInvalido`.

### R-ROB-03 · Repetida en el robo

- **Dado** banco 70 con TAMALES, PONCHE y BUÑUELOS reveladas; `Robo` con 6 s restantes
- **Cuando** el staff manda `RepetidaRobo` (B dijo PONCHE)
- **Entonces** sigue `Robo`; banco 70; la respuesta única no se gastó; R10 sigue con 6 s, no se reinicia (ver D-05).

### R-ROB-04 · Robo acertado

- **Dado** banco 70, `Robo` de B
- **Cuando** el staff manda `ResponderRobo(4)` (POZOLE)
- **Entonces** POZOLE revelada; banco 82; R10 cancelado; `FinRonda` con el banco ya repartido: marcador 0 – 82 (B).

- Variante en ronda 3 (×2): banco 140 → 164 con POZOLE.

### R-ROB-05 · Robo fallado

- **Dado** banco 70, `Robo` de B
- **Cuando** el staff manda `ResponderRobo(null)`
- **Entonces** banco 70; R10 cancelado; `FinRonda` con el banco ya repartido: marcador 70 – 0 (A).

### R-BAN-01 · El servidor calcula el banco

- **Dado** ronda 4 (×3), `Control` de A
- **Cuando** se revelan TAMALES y POZOLE
- **Entonces** banco 126 ((30 + 12) × 3). Ningún comando trae el monto.

### R-BAN-02 · El servidor reparte; el staff solo corrige

- **Dado** `Robo` de B con banco 70, marcador 0 – 0
- **Cuando** el staff manda `ResponderRobo(null)`
- **Entonces** el servidor cierra la ronda y reparte: marcador 70 – 0; `FinRonda`; el banco (70) y el beneficiario (A) se conservan para poder corregir. No hay comando de confirmar.

- **Dado** `FinRonda` con el banco 70 repartido a A
- **Cuando** el staff manda `ConfirmarReparto(B)`
- **Entonces** marcador 0 – 70 (el monto no cambia; evento `RepartoCorregido`); se puede volver a corregir mientras siga el `FinRonda`.

- `ConfirmarReparto` sin equipo, con el equipo que ya es beneficiario o fuera de `FinRonda` → `EstadoInvalido`. El marcador no baja de 0 (D-15).

### R-BAN-03 · Lo que no salió lo muestra el staff y vale 0

- **Dado** `Robo` de B con POZOLE, BOLO/AGUINALDO y ROMERITOS ocultas
- **Cuando** la ronda se cierra (robo acertado o fallado, o todas reveladas)
- **Entonces** el servidor reparte el banco (R-BAN-02) pero el tablero **no** recibe esas respuestas: siguen ocultas. `VistaStaff.restantesPorMostrar` = `[4, 5, 6]` y `SiguienteRonda` se rechaza con `EstadoInvalido` (no aparece en `comandosPermitidos`).

- **Dado** `FinRonda` con 4, 5 y 6 por mostrar
- **Cuando** el staff manda `RevelarRestante(5)`
- **Entonces** el tablero recibe la casilla 5 con su texto y 0 puntos (`revelada: false`) y la anima con el volteo, sin etiqueta: se distingue de las que dijeron los jugadores porque no lleva el color dorado; las demás siguen ocultas. Banco y marcador no cambian; el `turnoId` no cambia; el Deshacer del cierre sigue disponible (mostrar no es una acción deshacible).

- **Cuando** el staff manda `RevelarRestantes`
- **Entonces** se muestran de una vez las que falten (un evento por casilla, en orden). Con todas mostradas, `SiguienteRonda` queda permitido.

- `RevelarRestante` de una respuesta que salió, ya mostrada o inexistente → `DatosInvalidos`. Fuera de `FinRonda` → `EstadoInvalido`. `RevelarRestantes` sin nada por mostrar → `EstadoInvalido`.
- **Si no faltó ninguna** (por ejemplo, el equipo reveló las 6): no hay nada que mostrar, `restantesPorMostrar` viene vacío y `SiguienteRonda` está habilitado desde el cierre.
- **Última ronda:** igual. `SiguienteRonda` (que abre el desempate o cierra el juego) también espera a que estén todas mostradas.
- **Desempate:** no hay banco ni `FinRonda`; no hay restantes que mostrar. **Abandonada:** `TerminarPartida` no exige mostrar nada.
- **Modo manual:** igual (D-38). **Deshacer** el cierre vuelve a ocultar lo que ya se había mostrado, porque restaura el estado anterior al cierre.

### R-BAN-04 · Ajuste de marcador

- **Dado** `FinRonda` ya repartida, marcador 70 – 0
- **Cuando** el staff manda `AjustarMarcador(B, 10, "PONCHE se contó al equipo equivocado")`
- **Entonces** marcador 70 – 10; el log guarda equipo, puntos y motivo.

- Con motivo vacío → `DatosInvalidos`. En `Control` o `Robo` → `EstadoInvalido`.

### R-DES-01 · Desempate con pregunta nueva

- **Dado** ronda 4 repartida, marcador 200 – 200
- **Cuando** el staff manda `SiguienteRonda`
- **Entonces** estado `Desempate` con P7 (la primera de las 2 reservadas), ciclo 1, `BotonesAbiertos`.

### R-DES-02 · Solo decide el ganador

- **Dado** `Desempate` con P7, marcador 200 – 200
- **Cuando** A dice BUÑUELOS (16) y B dice PONCHE (24)
- **Entonces** gana B; marcador sigue 200 – 200; no hay banco ni turnos; estado `Terminada` con ganador B.

- Con el atajo: si A dice la #1, gana A sin que B conteste.

### R-DES-03 · Segunda pregunta y sorteo

- **Dado** `Desempate` con P7 y fallan los dos en el ciclo 3
- **Entonces** segunda pregunta de desempate (P8, la otra reservada al EMPEZAR; ver D-14), ciclo 1.

- **Dado** la segunda pregunta también llega al tope
- **Entonces** estado `Sorteo`.

- **Dado** `Sorteo`
- **Cuando** el staff manda `LanzarMoneda`
- **Entonces** el servidor elige un equipo con la fuente de azar inyectada; el tablero anima la moneda; `Terminada` con ese ganador; marcador sin cambio.

### R-PAU-01 · Pausa operativa y del sistema

- **Dado** `Reloj5s` de Ana con 3 s restantes
- **Cuando** el staff manda `Pausar`
- **Entonces** `Pausada` (operativa); R5 congelado con 3 s guardados; el tablero muestra "Pausa".

- **Dado** `PausaAutomatica` o `PausaRecuperada`
- **Cuando** el presentador manda `Reanudar`
- **Entonces** rechazo `NoPermitido`; solo el staff la quita.

### R-PAU-02 · Relojes al reanudar

- **Dado** `Pausada` con R5 de Ana congelado en 3 s
- **Cuando** el staff manda `Reanudar` tras 60 s
- **Entonces** `EsperaYaRepeti` de Ana; sin reloj; el uso de "Dar más tiempo" del turno se conserva.

- **Dado** `Pausada` con R10 congelado en 7 s
- **Cuando** el staff manda `Reanudar` en `t = 100`
- **Entonces** `Robo`; R10 vence en `t = 107`.

- **Dado** `Pausada` con R10 congelado en 2 s
- **Cuando** el staff manda `Reanudar` en `t = 100`
- **Entonces** R10 vence en `t = 105` (mínimo 5 s).

- **Dado** `Pausada` en `Responde1` o `Responde2` del cara a cara con R5 corriendo
- **Cuando** el staff manda `Reanudar`
- **Entonces** R5 arranca de nuevo con 5 s completos (equivale a volver a esperar; ver D-03).

- **Dado** `Pausada` con un aviso pendiente (`AvisoTiempo` o `AvisoRobo`)
- **Cuando** el staff manda `Reanudar`
- **Entonces** el aviso sigue igual, sin reloj (ver D-11).

### R-PAU-03 · En pausa no hay botones

- **Dado** cualquier pausa
- **Cuando** el staff manda `Revelar`, `MarcarX`, `MarcarPrimero` o `Deshacer`
- **Entonces** rechazo `EstadoInvalido`. Solo se aceptan `Reanudar` y `TerminarPartida`.

### R-PAU-04 · Pausa automática (Navidad: se cae el staff)

- **Dado** `Reloj5s` de Ana con 4 s, y el staff pierde la conexión en `t = 0`
- **Cuando** llega el fin de la gracia (10 s propuestos, ver D-12) sin reconexión
- **Entonces** `PausaAutomatica`; relojes congelados con lo que quedaba; el tablero muestra "Pausa: esperando al staff".

- **Dado** `PausaAutomatica` y el staff se reconecta
- **Entonces** sigue en pausa hasta que el staff manda `Reanudar` (aplica R-PAU-02).

- **Dado** el staff se reconecta antes de la gracia
- **Entonces** no hay pausa; si un reloj venció mientras tanto, su aviso ya está en la vista del staff.

- Si se cae el presentador, no pasa nada: no conduce en Navidad.

### R-PAU-05 · Pausa recuperada

- **Dado** `Robo` con R10 que vence en `t = 7`, y el servidor se reinicia en `t = 0`
- **Cuando** arranca y reconstruye la partida desde el log
- **Entonces** `PausaRecuperada` en menos de 10 s; aunque avance el tiempo, no hay ningún `RelojVencido`.

- **Dado** `PausaRecuperada` en `t = 12`
- **Cuando** el staff manda `Reanudar`
- **Entonces** R10 con lo que quedaba según la fecha límite (0 s), con mínimo 5 s → vence en `t = 17`.

### R-DSH-01 · Solo la última acción, en la ronda abierta

- **Dado** `Control` de A, banco 46 (TAMALES y BUÑUELOS), turno de Ana con R5 corriendo
- **Cuando** el staff manda `Revelar(2)` (PONCHE) y luego `Deshacer`
- **Entonces** PONCHE vuelve a estar oculta; banco 46; el puntero vuelve a Ana, en `AvisoTiempo` sin reloj (ver D-10).

- **Dado** la ronda 2 acaba de abrirse con `SiguienteRonda`
- **Cuando** el staff manda `Deshacer`
- **Entonces** rechazo `EstadoInvalido`: la última acción es de una ronda cerrada.

### R-DSH-02 · No después de un reloj, una corrección ni un ajuste

- **Dado** 3.ª X en `t = 0` y R10 venció en `t = 10` (`AvisoRobo`)
- **Cuando** el staff manda `Deshacer`
- **Entonces** rechazo `EstadoInvalido`.

- **Dado** `FinRonda` tras `ConfirmarReparto(B)` o tras `AjustarMarcador`
- **Cuando** el staff manda `Deshacer`
- **Entonces** rechazo `EstadoInvalido`. Para volver a corregir: `ConfirmarReparto` o `AjustarMarcador` (R-BAN-02, R-BAN-04).

- **Dado** `FinRonda` recién cerrada por un `ResponderRobo(4)` (marcador 0 – 82)
- **Cuando** el staff manda `Deshacer`
- **Entonces** vuelve a `Robo` con marcador 0 – 0, banco 70 y las restantes otra vez ocultas en el tablero (el cierre automático sí se deshace).

### R-DSH-03 · Cancela los relojes de la acción

- **Dado** X 2, banco 70, el staff manda la 3.ª `MarcarX` en `t = 0` (R10 vence en `t = 10`)
- **Cuando** el staff manda `Deshacer` en `t = 4`
- **Entonces** X = 2; estado `Control` de A en `AvisoTiempo` de Beto; banco 70; R10 cancelado (generación nueva). Al avanzar a `t = 30` no hay efecto.

### R-DSH-04 · Aviso de 3 s y sin rehacer

- **Dado** se deshizo `Revelar(2)`
- **Entonces** tablero, staff y presentador muestran "Se deshizo: Reveló PONCHE" durante 3 s; no existe comando para rehacer.

- **Dado** el último comando aceptado fue un `Deshacer`
- **Cuando** el staff manda otro `Deshacer`
- **Entonces** rechazo `EstadoInvalido` (no se encadena; ver D-10).

### R-FIN-01 · Gana el de más puntos

- **Dado** ronda 4 repartida, marcador 250 – 236
- **Cuando** el staff manda `SiguienteRonda`
- **Entonces** `Terminada`, ganador A.

- **Dado** marcador 200 – 200 → `Desempate` (R-DES-01).

### R-FIN-02 · Terminar a la mitad

- **Dado** ronda 2 en `Control`, marcador 70 – 40, R5 corriendo
- **Cuando** el staff confirma `TerminarPartida`
- **Entonces** `Abandonada`; marcador 70 – 40 guardado; sin ganador; R5 cancelado; fuera del ranking. Cualquier comando posterior → `EstadoInvalido`.

- También se acepta desde cualquier pausa.

### R-FIN-04 · Caducidad de partidas abandonadas

- **Dado** una partida sin terminar cuyo último comando fue hace más de 12 horas (o creada hace más de 12 horas sin ningún comando)
- **Cuando** el servidor revisa (al arrancar y cada 15 minutos)
- **Entonces** manda `TerminarPartida` como `Sistema`: queda `Abandonada`, como en R-FIN-02.

- La pausa recuperada que deja cada reinicio no cuenta como actividad.
- El plazo se cambia con `Juego__CaducidadPartidaHoras`; `0` lo apaga.

## 5. Tablas de decisión

### Cara a cara (y desempate)

"P1" = puntos del primero; "P2" = del rival.

| Primero | Rival | Resultado | Siguiente estado | Regla |
|---|---|---|---|---|
| Da la #1 | No contesta | Control del primero | `Control` | R-CAC-04 |
| En tablero (P1), no #1 | En tablero, P2 > P1 | Control del rival | `Control` | R-CAC-05 |
| En tablero (P1), no #1 | En tablero, P2 < P1 | Control del primero | `Control` | R-CAC-05 |
| En tablero, no #1 | Repetida | El rival contesta otra vez, R5 reinicia | `Responde2` | R-CAC-07 |
| En tablero, no #1 | No está | Control del primero | `Control` | R-CAC-05 |
| No está | En tablero | Control del rival | `Control` | R-CAC-06 |
| No está | No está, en la ronda | Muerte súbita: alternan sin pausa (primero, rival, primero…); el primero en acertar gana el control | `MuerteSubita` | R-CAC-13 |
| No está | No está, en el desempate, ciclo 1 o 2 | Ciclo +1, siguiente pareja, misma pregunta | `BotonesAbiertos` | R-DES-03 |

En el desempate, "Control de X" = "X gana la partida" (R-DES-02), y los ciclos y el tope siguen R-DES-03 (en la ronda los sustituye la muerte súbita, R-CAC-13). Puntos iguales entre dos respuestas distintas: ver D-08.

### Robo

| Respuesta del equipo que roba | Banco | Beneficiario del reparto | Regla |
|---|---|---|---|
| En tablero y oculta | Banco + puntos × multiplicador | Equipo que roba | R-ROB-04 |
| Ya revelada | Sin cambio; contesta otra vez; R10 sigue | — (sigue `Robo`) | R-ROB-03 |
| No está | Sin cambio | Equipo en control | R-ROB-05 |
| No contestó y venció R10 | Sin cambio; aviso al staff | La decide el staff con `ResponderRobo` | R-ROB-02 |

### Reparto del banco

| Cómo terminó la ronda | Beneficiario (lo reparte el servidor al cerrar) | Efecto en el marcador | Regla |
|---|---|---|---|
| Todas reveladas con menos de 3 X | Equipo en control | + banco al equipo en control | R-CTL-08, R-BAN-02 |
| Robo acertado | Equipo que robó (banco + robada) | + banco al que robó | R-ROB-04, R-BAN-02 |
| Robo fallado | Equipo en control | + banco al equipo en control | R-ROB-05, R-BAN-02 |

| Después, en `FinRonda` | Comando | Efecto | Regla |
|---|---|---|---|
| Corregir a quién se dio | `ConfirmarReparto(otro)` | − banco al beneficiario, + mismo banco al otro (no baja de 0) | R-BAN-02 |
| Corregir el marcador | `AjustarMarcador(eq, pts, motivo)` | + pts al equipo, con motivo en el log | R-BAN-04 |

Al cerrar la ronda las restantes siguen ocultas: el staff las muestra con 0 puntos y hasta entonces no hay siguiente ronda (R-BAN-03, D-38).

### Final

| Situación al cerrar la última ronda y tocar `SiguienteRonda` | Resultado | Regla |
|---|---|---|
| A > B | `Terminada`, gana A | R-FIN-01 |
| A = B | `Desempate` con la pregunta reservada | R-FIN-01, R-DES-01 |
| Desempate resuelto en la 1.ª o 2.ª pregunta | `Terminada`, gana quien ganó el duelo; marcador igual | R-DES-02 |
| Desempate: tope en la 2.ª pregunta | `Sorteo` → `LanzarMoneda` → `Terminada` | R-DES-03 |
| `TerminarPartida` en cualquier momento antes | `Abandonada`, sin ganador | R-FIN-02 |

## 6. Máquina de estados

Aplica las correcciones de la sección 13 del plan y D19: sin empate de 150 ms. Cada flecha lleva su regla.

**Deshacer** (R-DSH-01) regresa al estado anterior a la última acción. Si ese estado tenía un reloj corriendo, se vuelve a su subestado de aviso, sin reloj. Abajo solo se dibujan los casos del plan (`Robo → Control` y salir de `FinRonda` si el cierre fue la última acción).

### 6.1 Partida

```mermaid
stateDiagram-v2
    [*] --> Preparando
    Preparando --> Emparejando : CargarConfiguracion · R-PRE-01
    Emparejando --> Reglas : EmpezarPartida · R-PRE-03, R-PRG-02
    Reglas --> Ronda : SiguienteRonda · R-GEN-01
    Ronda --> Ronda : SiguienteRonda, quedan rondas · R-GEN-01
    Ronda --> Terminada : SiguienteRonda, última ronda sin empate · R-FIN-01
    Ronda --> Desempate : SiguienteRonda, última ronda con empate · R-FIN-01, R-DES-01
    Desempate --> Terminada : hay ganador · R-DES-02, R-DES-03
    Ronda --> PreguntasAgotadas : falta pregunta · R-PRG-03
    Desempate --> PreguntasAgotadas : falta pregunta · R-PRG-03
    PreguntasAgotadas --> Ronda : ElegirPregunta · R-PRG-03
    PreguntasAgotadas --> Desempate : ElegirPregunta · R-PRG-03
    Terminada --> [*]
```

### 6.2 Pausas y abandono

`EstadoDeJuego` = `Reglas`, `Ronda`, `Desempate` o `PreguntasAgotadas`. Al reanudar se vuelve al mismo subestado, con R-PAU-02.

```mermaid
stateDiagram-v2
    EstadoDeJuego --> Pausada : Pausar · R-PAU-01
    Pausada --> EstadoDeJuego : Reanudar · R-PAU-02
    EstadoDeJuego --> PausaAutomatica : staff sin conexión tras la gracia · R-PAU-04
    PausaAutomatica --> EstadoDeJuego : Reanudar del staff · R-PAU-01, R-PAU-02
    EstadoDeJuego --> PausaRecuperada : reinicio del servidor · R-PAU-05
    PausaRecuperada --> EstadoDeJuego : Reanudar del staff · R-PAU-05, R-PAU-02
    EstadoDeJuego --> Abandonada : TerminarPartida · R-FIN-02
    Pausada --> Abandonada : TerminarPartida · R-FIN-02
    PausaAutomatica --> Abandonada : TerminarPartida · R-FIN-02
    PausaRecuperada --> Abandonada : TerminarPartida · R-FIN-02
    Abandonada --> [*]
```

### 6.3 Ronda: cara a cara

```mermaid
stateDiagram-v2
    [*] --> BotonesAbiertos
    BotonesAbiertos --> BotonesAbiertos : OtraVez · R-CAC-02
    BotonesAbiertos --> Responde1 : MarcarPrimero, arranca R5 · R-CAC-01, R-CAC-03
    state Responde1 {
        [*] --> R1Reloj
        R1Reloj --> R1Aviso : RelojVencido · R-CAC-03
        R1Aviso --> R1Reloj : DarMasTiempo, una vez · R-CAC-03
    }
    Responde1 --> BotonesAbiertos : OtraVez, reiniciar botones · R-CAC-11
    Responde1 --> Control : ResponderCara la 1, atajo · R-CAC-04
    Responde1 --> Responde2 : ResponderCara otra · R-CAC-05
    Responde1 --> Responde2 : ResponderCara No está · R-CAC-05
    state Responde2 {
        [*] --> R2Reloj
        R2Reloj --> R2Aviso : RelojVencido · R-CAC-03
        R2Aviso --> R2Reloj : DarMasTiempo, una vez · R-CAC-03
        R2Reloj --> R2Reloj : RepetidaCara · R-CAC-07
        R2Aviso --> R2Reloj : RepetidaCara · R-CAC-07
    }
    Responde2 --> Control : ResponderCara, gana más puntos · R-CAC-05, R-CAC-06
    Responde2 --> Control : No está y el primero acertó · R-CAC-05
    Responde2 --> MuerteSubita : fallan los dos en la ronda · R-CAC-13
    MuerteSubita --> MuerteSubita : No está, habla el otro equipo · R-CAC-13
    MuerteSubita --> Control : acierta el que habla · R-CAC-13
    PreguntasAgotadas --> BotonesAbiertos : ElegirPregunta · R-PRG-03
    Control --> [*] : el equipo con control juega · R-CAC-12
```

### 6.4 Ronda: control, robo y fin de ronda

```mermaid
stateDiagram-v2
    [*] --> Control : control ganado · R-CAC-12
    state Control {
        [*] --> EsperaYaRepeti
        EsperaYaRepeti --> Reloj5s : YaRepeti · R-CTL-03
        Reloj5s --> AvisoTiempo : RelojVencido · R-CTL-04
        AvisoTiempo --> Reloj5s : DarMasTiempo, una vez por turno · R-CTL-05
        Reloj5s --> Reloj5s : MarcarRepetida · R-CTL-06
        AvisoTiempo --> Reloj5s : MarcarRepetida · R-CTL-06
        Reloj5s --> EsperaYaRepeti : Revelar, quedan ocultas · R-CTL-01
        AvisoTiempo --> EsperaYaRepeti : Revelar, quedan ocultas · R-CTL-01
        Reloj5s --> EsperaYaRepeti : MarcarX 1 o 2 antes del cero · R-CTL-07
        AvisoTiempo --> EsperaYaRepeti : MarcarX 1 o 2 · R-CTL-04
    }
    Control --> Robo : MarcarX tercera, arranca R10 · R-CTL-07, R-ROB-01
    Control --> FinRonda : Revelar la última oculta · R-CTL-08
    state Robo {
        [*] --> Reloj10s
        Reloj10s --> AvisoRobo : RelojVencido · R-ROB-02
        Reloj10s --> Reloj10s : RepetidaRobo · R-ROB-03
        AvisoRobo --> AvisoRobo : RepetidaRobo · R-ROB-03
    }
    Robo --> FinRonda : ResponderRobo acierto · R-ROB-04
    Robo --> FinRonda : ResponderRobo No está · R-ROB-05
    Robo --> Control : Deshacer la tercera X · R-DSH-01, R-DSH-03
    state FinRonda {
        [*] --> Repartida : el servidor reparte · R-BAN-02
        Repartida --> Repartida : RevelarRestante, RevelarRestantes · R-BAN-03, D-38
        Repartida --> Repartida : ConfirmarReparto, corrección · R-BAN-02
        Repartida --> Repartida : AjustarMarcador · R-BAN-04
    }
    FinRonda --> Control : Deshacer el cierre, sin corregir ni ajustar · R-DSH-01, R-DSH-02
    FinRonda --> Robo : Deshacer el cierre, sin corregir ni ajustar · R-DSH-01, R-DSH-02
    FinRonda --> [*] : SiguienteRonda, con todas las restantes mostradas · R-GEN-01, D-38
```

### 6.5 Desempate

Reutiliza el cara a cara de 6.3. Sale por `Resuelto` o por `Sorteo`.

```mermaid
stateDiagram-v2
    [*] --> Duelo1 : SiguienteRonda con empate · R-FIN-01, R-DES-01
    state "Cara a cara con la pregunta de desempate" as Duelo1
    state "Cara a cara con la 2.a pregunta" as Duelo2
    Duelo1 --> Resuelto : alguien gana el duelo · R-DES-02
    Duelo1 --> Duelo2 : tope de 3 ciclos · R-DES-03
    Duelo2 --> Resuelto : alguien gana el duelo · R-DES-02
    Duelo2 --> Sorteo : tope de 3 ciclos · R-DES-03
    Sorteo --> Resuelto : LanzarMoneda · R-DES-03
    Resuelto --> [*] : a Terminada · R-FIN-01
```

## 7. Modo manual (respaldo de Navidad)

El plan lo pide como respaldo obligatorio: **el staff controla todo sin relojes automáticos**. Mientras está activo no se programa ningún R5 ni R10 y nunca llega un `RelojVencido`; todo lo demás sigue estas reglas. Todavía no tiene ID de regla (D-17).

### R-GEN-04 · Modo manual

- **Navidad:** sí. Las partidas nuevas **nacen con el modo manual activo** (D-44). El staff lo activa o lo quita con `CambiarModoManual(activo)` en cualquier fase no terminal; quitarlo activa los relojes.
- **Dado** el modo manual activo, **cuando** cualquier comando abriría un R5 o un R10, **entonces** no se programa ningún reloj y el tablero no muestra reloj.
- En modo manual, además, `AsignarControl(equipo)` y `AjustarMarcador` se permiten en cualquier fase no terminal. Todo lo demás sigue estas reglas.
- **No existe el paso `EsperaYaRepeti`**: el turno nace y sigue en `Respondiendo` (al abrir un turno, tras revelar o X, al reanudar, al deshacer y al activar el modo con un turno esperando). `YaRepeti` se rechaza con `EstadoInvalido` y no aparece en `comandosPermitidos`; `MarcarRepetida`, `Revelar` y `MarcarX` funcionan de inmediato (D-25, D-29).
- Si en `PreguntasAgotadas` no queda ninguna pregunta libre: se sigue con la hoja impresa (runbook).

## Decisiones del integrador (5 dic 2026)

Respuestas a las dudas de la primera versión de este documento. Las tomó el líder técnico para no frenar la construcción; Gilberto puede cambiar cualquiera y se ajusta en un PR.

| # | Decisión |
|---|---|
| D-01 | No hay `CargarConfiguracion`. El staff crea la partida desde su celular con `POST /api/partidas` (equipos e integrantes, multiplicadores opcionales); las preguntas salen del CSV del servidor. `Emparejando` y `Reglas` son pantallas, no fases del motor: el motor arranca en `Preparando` |
| D-02 | `YaRepeti` lo manda el staff |
| D-03 | Se acepta la propuesta: el R5 del primero arranca con `MarcarPrimero`; el del rival, al resolverse la respuesta del primero; al reanudar, 5 s completos |
| D-04 | Reinicia a 5 s |
| D-05 | El R10 sigue corriendo |
| D-06 | No cuenta. Un solo comando `OtraVez` |
| D-07 | Por ronda; el staff elige el equipo con `AsignarControl(equipo)` (paso `EligeControl` del cara a cara) |
| D-08 | El CSV rechaza dos respuestas con los mismos puntos en una pregunta (R-PRG-01). Así no hay empate posible |
| D-09 | Independientes: el cara a cara tiene su propio puntero por equipo (empieza en el capitán); los turnos siguen el suyo |
| D-10 | Se acepta la propuesta: vuelve al subestado de espera sin reloj; no se encadena (tras deshacer, hace falta una acción nueva); `Pausar`/`Reanudar` no cuentan |
| D-11 | Se acepta la propuesta: en toda fase no terminal; el aviso se conserva |
| D-12 | 10 s |
| D-13 | *Reemplazada por D-36.* Antes: `ConfirmarReparto(equipo?)` confirmaba lo calculado o lo daba a otro equipo |
| D-14 | Se reservan **2** de desempate al EMPEZAR (rondas + 2 de reemplazo + 2 de desempate). La pareja sigue la fila del cara a cara. El staff toca `LanzarMoneda` y el servidor decide al azar (queda en el log) |
| D-15 | Se permiten puntos negativos (distintos de 0) con motivo obligatorio; el marcador no baja de 0 |
| D-16 | *Superada por D-43.* Antes: en el orden del CSV, saltando las ya jugadas en partidas anteriores del mismo servidor (el código nunca llegó a saltarlas: siempre repartía desde el principio de la copia). El CSV no trae `revisada`: todo lo que está en el CSV se considera revisado, y eso sigue igual |
| D-17 | ID `R-GEN-04` (arriba), comando `CambiarModoManual(activo)` |
| D-18 | Presentador con PIN. Sin admin en Navidad: los PIN están en el `.env` del servidor. Lo demás, en [08-seguridad.md](08-seguridad.md) y [06-contratos.md](06-contratos.md) |
| D-19 | Se agregan al código: `Fase.PreguntasAgotadas`, `PasoCara.EligeControl` y `PasoCara.Sorteo`, y los comandos `AsignarControl`, `ElegirPregunta`, `LanzarMoneda`, `CambiarModoManual` y `ConfirmarReparto(equipo)` (`RevelarRestantes` se quitó en D-36 y volvió, con otro sentido, en D-38) |

### Decisiones tomadas al implementar el motor (5 dic 2026)

Ambigüedades que el documento no resolvía. Se eligió lo más simple; Gilberto puede cambiarlas.

| # | Decisión |
|---|---|
| D-20 | R-PRE-03 con D-14: EMPEZAR exige rondas + 2 de reemplazo + **2** de desempate (8 con 4 rondas). Los ejemplos de R-PRE-03 ("hacen falta 7"; "se reservan 7, P8 y P9 libres") y R-PRG-03 ("libres P8, P9") se leen con 8: con 9 preguntas solo P9 queda libre y P8 es la 2.ª de desempate. Queda anotado como `desync` para confirmar. "Staff conectado" lo revisa Application; el motor solo cuenta las preguntas válidas según R-PRG-01 |
| D-21 | Pausa automática (R-PAU-04): Application manda `Pausar` con rol `Sistema` al acabar la gracia, y queda `TipoPausa.Sistema`. `IMotor.Recuperar` deja `Recuperada`; es idempotente: si ya había pausa (de cualquier tipo) no emite nada y se conserva la que había, y antes de abrir la primera ronda tampoco. `Pausar` en `Preparando` → `EstadoInvalido`. En la recuperada, lo que le queda al reloj se calcula al reanudar con la fecha límite (R-PAU-05) |
| D-22 | Un `RelojVencido` de generación vieja, cancelado o congelado en pausa se acepta sin eventos: no es un rechazo y no cambia nada |
| D-23 | El `turnoId` sube con los eventos que cambian quién responde o la fase (marcar primero, respuestas, X, revelar, control, rondas, pausa, reanudar, deshacer). No sube con relojes (iniciar, cancelar, vencer), "Dar más tiempo", "Ya repetí", repetidas, ajustes ni modo manual: así un reloj que vence no invalida la X que el staff ya tocó |
| D-24 | "Dar más tiempo" solo desde el aviso (reloj en cero), como en la máquina de estados; con el reloj corriendo, `EstadoInvalido` |
| D-25 | `Revelar` y `MarcarX` también se aceptan en `EsperaYaRepeti` (sin "Ya repetí"); en modo manual ese paso no existe (D-37); `MarcarRepetida`, solo con el jugador respondiendo. `ResponderCara` o `Revelar` con una ya revelada → `DatosInvalidos` (para eso está Repetida) |
| D-26 | `ResponderRobo(n)` con una ya revelada cuenta como `RepetidaRobo` (R-ROB-03): no gasta la respuesta ni toca el R10 |
| D-27 | La fila del cara a cara avanza en los dos equipos cada vez que se juega un ciclo completo (resuelto o fallado), también entre rondas y en el desempate. "Otra vez" no la mueve |
| D-28 | `EmpezarPartida` deja la fase en `Preparando` con ronda 0 (pantalla "Reglas"). La vista lleva `ronda.numero = 0` para distinguirla de "antes de empezar" (`ronda = null`) |
| D-29 | Modo manual: `AsignarControl` con la ronda abierta en `CaraACara`, `Control`, `Robo` o `PreguntasAgotadas` (deja X en 0); `AjustarMarcador` en cualquier fase no terminal. Activarlo cancela el reloj en curso sin aviso y pasa un turno que esperaba "Ya repetí" a `Respondiendo` (D-37); quitarlo no arranca ninguno. No se cambia en pausa (R-PAU-03) |
| D-30 | Deshacer: `Pausar`, `Reanudar` y `CambiarModoManual` no cuentan como acción ni borran la última; al deshacer se conserva el modo manual. Sí se deshacen `ElegirPregunta`, "Dar más tiempo", "Ya repetí" y las repetidas. Borran la posibilidad de deshacer: un reloj vencido, una corrección de reparto, un ajuste de marcador y abrir ronda o desempate. El cierre automático de la ronda no la borra (D-36) |
| D-31 | La moneda sale del `commandId` de `LanzarMoneda` (FNV-1a de sus bytes: par = A, impar = B). Es determinista y queda en el evento `MonedaLanzada` con su semilla. Se acepta que el resultado dependa de un dato que genera la pantalla del staff: el staff es de confianza y de todos modos puede asignar el control a mano; no se busca resistencia a manipulación |
| D-32 | En el desempate, la respuesta acertada se revela en el tablero pero no suma banco (R-DES-02) |
| D-33 | La época del dueño (R-GEN-03) no viaja en `Comando`: en Navidad no hay traspaso y la valida Application, igual que el `commandId` repetido. El motor valida rol y `turnoId` |
| D-34 | Los eventos guardan solo ids de pregunta, no su texto. Al crearse, la partida guarda en la tabla `Partidas` su copia de la configuración y de las preguntas; la reconstrucción usa el log + esa copia, nunca el CSV actual (que pudo editarse). Ver [ADR 0003](adr/0003-log-de-acciones-y-deshacer.md) |
| D-35 | El `turnoId` es obligatorio en los comandos de juego; sin él → `DatosInvalidos`. Es opcional solo en `Pausar`, `Reanudar`, `TerminarPartida`, `CambiarModoManual` y `RelojVencido`. Orden de validación del motor: rol → partida terminada (`EstadoInvalido`) → `turnoId` → pausa → fase. Un `AjustarMarcador` o una corrección de reparto borran la posibilidad de deshacer. Al deshacer en modo manual no queda aviso de tiempo. El tablero ve "Se deshizo la última acción" sin detalle (puede nombrar una respuesta que vuelve a estar oculta); staff y presentador ven el detalle |
| D-36 | Reparto automático (observación 9). Al cerrar la ronda (última respuesta revelada, o `ResponderRobo`), el servidor emite `RondaCerrada { beneficiario, puntos }`: suma el banco al beneficiario y deja el banco y el beneficiario guardados (las restantes **ya no** se revelan solas: D-38). No existe `PorConfirmar`. `ConfirmarReparto(equipo)` es una corrección (`RepartoCorregido { de, a, puntos }`) válida solo en `FinRonda` y con un equipo distinto del beneficiario actual; sin equipo se rechaza con `EstadoInvalido`; puede repetirse. Corregir y `AjustarMarcador` borran el deshacer; el cierre automático no. `SiguienteRonda` exige `FinRonda`. Las partidas guardadas antes de este cambio no se migran. Reemplaza a D-13 |
| D-37 | Modo manual sin "Ya repetí" (observación 3). `PasoControl.EsperaYaRepeti` no existe en modo manual: los turnos nacen en `Respondiendo`; activar el modo, reanudar o deshacer también dejan `Respondiendo`. La pantalla no oculta nada por su cuenta: `YaRepeti` simplemente no sale en `comandosPermitidos` |
| D-38 | Restantes manuales (6 dic 2026, revierte en parte D-36). El reparto sigue siendo automático, pero las respuestas que faltaron ya no llegan solas al tablero: el staff las muestra con `RevelarRestante(numero)` (una) o `RevelarRestantes` (todas), evento `RestanteRevelada { numero }` (uno por casilla). Valen 0 y no tocan banco ni marcador (R-BAN-03). Solo en `FinRonda`; fuera de ahí `EstadoInvalido`; número que salió, ya mostrado o inexistente → `DatosInvalidos`; `RevelarRestantes` sin nada pendiente → `EstadoInvalido`. `SiguienteRonda` se rechaza con `EstadoInvalido` mientras quede alguna por mostrar (incluida la última ronda); si no faltó ninguna, está habilitado. No cambian el `turnoId`, no son una acción deshacible y no borran el Deshacer del cierre; deshacerlo vuelve a ocultarlas. Funciona igual en modo manual. `Terminada` por desempate y `Abandonada` no exigen nada. Un `commandId` repetido devuelve el mismo resultado (Application). La vista del staff trae `restantesPorMostrar`. Las partidas guardadas con el comportamiento de D-36 se recuperan con las restantes por mostrar (los eventos viejos ya no ocultan nada) |
| D-39 | X animada en el tablero (6 dic 2026). Un fallo deja una señal transitoria en `VistaTablero.fallo { id, tipo, equipo }`: `XMarcada` (`Turno`, equipo en control), `RespuestaCara` con "No está" (`CaraACara`, el equipo que contestó) y `RoboRespondido` sin respuesta (`Robo`, el equipo que robaba). `id` = `EstadoPartida.Fallos`, contador que solo crece y sale solo del log (reproducible); Deshacer lo conserva para no repetir ids. Una ronda o desempate nuevo pone el fallo en null. El tablero anima la X solo con un `id` mayor al último visto: la primera vista o una reconexión no repiten la animación. `Turno` ya se anima con `xs`, así que el tablero solo agrega la X para `CaraACara` y `Robo` (en el robo llega con la fase ya en `FinRonda`). Un acierto, una Repetida o "Dar más tiempo" no son fallo. No lleva texto de respuestas |
| D-40 | Pantalla de preguntas (6 dic 2026). `/staff/preguntas` ve, agrega, edita, elimina, importa y exporta las preguntas **editando `preguntas.csv`**: el archivo del volumen sigue siendo la fuente de verdad y la base de datos **no se toca** (sin tablas ni migraciones nuevas). Cada cambio se hace con un cerrojo, guarda antes una copia con marca de tiempo en `Juego__CarpetaRespaldos` (las últimas 20) y escribe a un temporal en la misma carpeta que se renombra encima. La validación es **la misma** del lector del CSV (R-PRG-01, D-08, ids únicos) más límites de longitud: id 20, categoría 40, pregunta 200, respuesta 80, 500 preguntas, 1 MiB por importación. Aplica desde la **siguiente partida**: la partida en curso conserva su copia (D-34). Quedar con menos de 8 preguntas válidas (D-14, D-20) no se bloquea: la respuesta trae una `advertencia` y la pantalla la muestra. Al reescribir, las líneas inválidas que ya había se pierden del archivo (el juego igual las ignoraba); quedan en la copia de respaldo. Solo rol Staff: el tablero y el presentador no pueden leer respuestas por aquí. Opciones simples: el id nuevo es el siguiente número libre con el prefijo y ancho de los ids existentes (`P13`); un `reemplazar` o un archivo sin ninguna pregunta válida no se aplica; el enlace está en Nueva partida y no en Más acciones, porque salir de `/staff` en plena partida desconecta al staff (pausa automática, R-PAU-04) |
| D-41 | Sonido del tablero desde el staff (6 dic 2026). El staff ajusta en «Más acciones» silencio general, música sí/no, efectos sí/no (aciertos, X, aplausos) y volumen (0 a 100) del tablero con el comando `AjustarAudio { volumen, silenciado, musica, efectos }`; con el silencio general activo la hoja deshabilita música, efectos y volumen y conserva sus valores (v0.14). **No es parte de la partida**: no pasa por el motor (`Decidir`), no genera eventos, no se guarda en el log y no cambia `turnoId`, `version` ni el Deshacer; no hay cambios de esquema de base de datos. El servicio de partidas lo atiende después de los permisos y la idempotencia (mismo `commandId`, mismo resultado) y lo entrega al publicador, que lo guarda **solo en memoria** y lo pone en la vista: `VistaTablero.audio` (null si el staff nunca lo tocó; el tablero usa entonces sus preferencias locales) y `VistaStaff.audio` (siempre trae valores; los de arranque son volumen 70, sin silencio, música sí). Por eso se pierde al reiniciar el servidor, y se suelta cuando la partida termina. Solo rol Staff puede mandarlo; el tablero y el presentador reciben `NoPermitido`. Se rechaza con `DatosInvalidos` si el volumen no va de 0 a 100 y con `EstadoInvalido` si la partida ya terminó. No aparece en `comandosPermitidos` (esa lista es lo que el motor aceptaría): la pantalla muestra el control cuando la vista trae `audio`. El tablero aplica el audio del staff una sola vez por cambio, así que lo que se mueva a mano en el proyector no se pisa hasta que el staff mande otro ajuste |
| D-42 | Orden manual y revolver (7 dic 2026). Desde `/staff/preguntas` el staff **arrastra** las preguntas (asa y número de posición por fila; botones subir/bajar y flechas de teclado como alternativa) o toca **REVOLVER**. El orden **es el del archivo**: `PUT /api/preguntas/orden` (lista completa de ids) y `POST /api/preguntas/revolver` reescriben `preguntas.csv` con las mismas garantías de D-40 (cerrojo, copia de respaldo antes, temporal que se renombra encima, misma validación) y **sin tocar la base de datos**. La lista debe traer exactamente los ids del banco: vacía o con repetidos → `400`; si falta o sobra alguno (el banco cambió desde otra pantalla) → `409` y no se escribe nada. Revolver usa Fisher-Yates con azar criptográfico y, con 2 o más preguntas, siempre deja un orden distinto. Con un filtro (categoría o búsqueda) se ordena **dentro de lo visible**: las preguntas filtradas se reacomodan entre los lugares que ya ocupaban en el banco y las demás no cambian de posición (v0.14); `PUT /api/preguntas/orden` sigue recibiendo la lista completa. REVOLVER sigue deshabilitado con filtro. Importar CSV, Exportar CSV y Descargar plantilla viven en el menú «Acciones» de la pantalla de Preguntas; la plantilla se genera en el navegador con el encabezado del servidor y dos filas de ejemplo. El número grande de cada fila es su posición y el id va en chico. Revolver no tiene Deshacer: bastan la confirmación previa y la copia de respaldo. La pantalla actualiza al instante y vuelve atrás si el servidor lo rechaza. Solo Staff. Aplica desde la siguiente partida (D-34) |
| D-43 | Orden aleatorio por partida (7 dic 2026, reemplaza a D-16). `POST /api/partidas` recibe `ordenAleatorio` (booleano, **por defecto `true`** si no viene, para clientes y pruebas viejas). Con `true`, al crear la partida `ServicioDePartidas` baraja **su copia** de las preguntas, fuera del motor (como la moneda, D-31): la copia ya barajada se guarda en `Partidas` y es la que reconstruye la partida tras un reinicio (D-34), así el log la contiene y el motor sigue puro y reproducible. Con `false` la copia queda en el orden del CSV, que es el de la lista de Preguntas (D-42); ese caso **no** salta las ya jugadas, para que "lo que ves en la lista es lo que sale". Con `true` no se repite entre partidas: las preguntas se ordenan por **cuántas veces salieron** en partidas del mismo servidor (se cuenta desde el log: las que se abrieron como ronda, desempate o reemplazo; sin tablas nuevas), las nunca jugadas primero y al azar dentro de cada grupo. El motor reparte desde el principio de la copia (rondas, 2 de reemplazo, 2 de desempate) y lo que sobra queda para la elección manual (R-PRG-03). **Al agotarse el banco** (quedan menos nunca jugadas de las que usa la partida) se completa con las que menos han salido; cuando todas salieron el mismo número de veces, se vuelve a barajar todo. La pantalla Nueva partida trae el interruptor "Preguntas en orden aleatorio", activado por defecto, con la ayuda "Si lo apagas, salen en el orden de la lista de Preguntas". En pruebas el azar se inyecta con semilla (`IAzar`) |
| D-44 | Modo manual por defecto (7 dic 2026, cambia el arranque de R-GEN-04). Las partidas nuevas nacen **con el modo manual activo**: no se programa ningún reloj, no hay "Ya repetí" y el staff muestra la etiqueta Manual. El interruptor de "Más acciones" (`CambiarModoManual(false)`) sigue activando los relojes. Dónde se fija: `ConfigPartida.ModoManualInicial` (por defecto `false` en el motor, así el motor y sus pruebas no cambian); `Motor.Crear` lo copia a `EstadoPartida.ModoManual`. `POST /api/partidas` acepta `modoManual` (booleano, **por defecto `true`** si no viene) y lo guarda en la configuración de la partida, que ya forma parte del log (D-34): el estado inicial se deriva del log y reconstruye igual tras un reinicio. Sin esquema nuevo: las partidas guardadas antes no traen el campo, se leen con `false` y siguen con relojes. Las pruebas que dependen de relojes lo piden (`modoManual: false`) |
| D-45 | Ojo de la pregunta = mostrar en el tablero (7 dic 2026). Hasta ahora `PreguntaMostrada` se encendía con `MarcarPrimero` y alimentaba al tablero; en el staff, el ojo solo ocultaba la pregunta en su propia pantalla (inútil). Ahora: **en el staff la pregunta siempre se ve** y el ojo controla si **el tablero la muestra durante el cara a cara y el desempate**. Comando `AlternarPreguntaEnTablero` (rol Staff, con `turnoId`, idempotente por `commandId` en Application), evento `PreguntaEnTableroCambiada { visible }` que queda en el log y estado `PreguntaEnTablero`. Solo se acepta en `CaraACara` y `Desempate` con pregunta abierta (otra fase → `EstadoInvalido`); no cambia el `turnoId`, no es una acción deshacible ni la deshace Deshacer. **Nace oculta** al abrir cada pregunta (ronda, desempate, reemplazo o elegida a mano). La vista del tablero trae `pregunta` en el cara a cara y el desempate **solo con el ojo encendido**; en `Control`, `Robo` y `FinRonda` (y fases siguientes) sigue como antes, visible desde que `PreguntaMostrada` se enciende (al ganar el control), así que `MarcarPrimero` ya no la muestra. Anti-fuga: solo viaja el texto de la pregunta, nunca respuestas sin revelar. `VistaStaff.preguntaEnTablero` dice si el tablero la muestra ahora, para pintar el ojo. Las partidas guardadas se leen igual: no hay eventos viejos que lo contradigan (en el cara a cara de una partida abierta antes del cambio la pregunta quedará oculta hasta tocar el ojo) |
| D-46 | Muerte súbita (8 dic 2026, reemplaza a R-CAC-08 y R-CAC-09 **en la ronda**). Si el primero falla y el rival también, no se rota la pareja ni se cambia la pregunta: entra `MuerteSubita` con la misma pregunta. Los dos jugadores del duelo alternan una respuesta cada uno (R5 y "Dar más tiempo" como siempre); la alternancia sigue sin pausa: primero, rival, primero, rival… (tras los dos fallos del duelo vuelve a hablar quien ganó el botón). El primero en acertar gana el control y su respuesta suma al banco; fallar no es X ni se descarta. No hay "Repetida" (no hay nada revelado). El desempate no cambia. Consecuencias: por defecto la ronda no gasta reemplazos, y desaparecen el paso `EligeControl` y el evento `EleccionDeControlPedida`; los 2 reemplazos se siguen reservando al EMPEZAR por si se activa D-47 |
| D-47 | Cambio de pregunta opcional en la muerte súbita (8 dic 2026). `ConfigPartida.CiclosMuerteSubita` (`ciclosMuerteSubita` en `POST /api/partidas`, entero 1 a 10, vacío = nunca; **por defecto vacío**). Con N, tras N ciclos de muerte súbita sin acierto la pareja rota y entra el siguiente reemplazo con botones nuevos (ciclo 1); si no quedan, `PreguntasAgotadas`. Falta el control en la pantalla de configurar partida (pendiente de diseño en Figma) |
| D-48 | Avatar y color por equipo (9 dic 2026). Cada equipo elige, al crear la partida, uno de 8 avatares (`chamaco`, `bolita`, `nube`, `estrella`, `gota`, `panal`, `pastilla`, `arbolito`) y uno de 12 colores (`oro`, `naranja`, `coral`, `rojo`, `rosa`, `violeta`, `azul`, `celeste`, `cian`, `menta`, `lima`, `crema`). `EquipoConfig.Avatar/Color` (`avatar` y `color` en cada equipo de `POST /api/partidas`; ids en minúscula) y `EquipoVista.Avatar/Color` en las tres vistas. **Los equipos no repiten avatar ni color**: el servidor responde 400 si coinciden o si un id no existe; lo que no se elige se completa con el de por defecto (A: chamaco/oro, B: bolita/naranja) o, si el rival ya lo tomó, con el primero libre. Las partidas guardadas antes no traen el campo y usan los de por defecto. El avatar no habla: expresa 9 estados (espera, feliz, celebra, ay, triste, pensando, ladrón, sorpresa, pausa) y hace sonidos de emoción sintetizados. Diseño aprobado en Figma (hoja «Avatares — 8 para elegir», v0.17); guía de creación en el vault, `06 IA/Creado por IA/Cien Chamacos Dijeron - avatares, guia de creacion.md` |
| D-49 | Música de la partida (10 dic 2026). En el repo viaja **una sola** canción, la de por defecto (`deck-the-halls-dizzy-crow`, Deck the Halls de Dizzy Crow, CC BY 4.0, convertida a Opus en `web/public/musica/deck-the-halls.opus`). Las otras 27 del catálogo (`src/Infrastructure/Musica/catalogo.json`, con autor, licencia y fuente) **se descargan a pedido del staff** desde su fuente original al volumen `/data/musica`, para que quien instale el juego solo baje la que le interese (`POST /api/musica/{id}/descargar`; ver [06-contratos.md](06-contratos.md) y [08-seguridad.md](08-seguridad.md)). `SolicitudPartida.Musica` (`musica` en `POST /api/partidas`, id de pista) se guarda en `ConfigPartida.Musica`; sin valor o en partidas guardadas antes cuenta como la de por defecto. El servidor responde 400 (`musica`) si el id no existe o si la pista no está descargada. La vista de los tres roles trae `comun.musica` (id ya resuelto, nunca null); si el archivo no está (404), el cliente cae a la de por defecto. Descargar o borrar música no afecta a una partida en curso. Música del programa original: prohibida (ADR 0017) |
| D-50 | Pregunta visible al presionar y música en la pausa (10 dic 2026). Ajuste a D-45 y D-49 tras probar la partida: (1) en el cara a cara y el desempate el tablero **muestra la pregunta en cuanto alguien presiona el botón** (`PrimeroMarcado` enciende `PreguntaEnTablero`), porque ya la oyeron; sigue naciendo oculta al abrir cada pregunta y el ojo del staff todavía puede ocultarla o volver a mostrarla; (2) la **música de la partida sigue sonando durante la pausa** (antes se pausaba); solo la cortan el silencio, el interruptor de música, el volumen 0 o el fin de la partida |
| D-51 | Sonido del tablero: volumen de música propio, avisos de fallo y estado de conexión (11 dic 2026, amplía D-41 y D-49). (1) **Dos barras de volumen**: `AjustarAudio` trae `volumenMusica` (0 a 100, por defecto 100; fuera de rango → `DatosInvalidos`) y `volumen` pasa a ser el de los **efectos**. La música suena a su base del tablero (0.25; 0.1 mientras suena un efecto grande) por `volumenMusica`, y con 0 no suena. Comandos, vistas o preferencias locales anteriores no traen el campo y valen 100, así que nada suena distinto tras actualizar. El tablero tiene fila de música y fila de efectos; el staff, «Volumen de la música» y «Volumen de los efectos» en Más acciones. (2) **Activar sonido**: sin sonido activo el tablero muestra, sobre la escena atenuada, el botón grande «ACTIVAR SONIDO» (clic en cualquier parte o cualquier tecla); si el navegador suspende el `AudioContext` (`onstatechange`, `visibilitychange`) el botón vuelve. (3) **Fallos de la música**: si la canción no carga o `play()` es rechazado, se reintenta con espera creciente (2 s, 4 s… hasta 30 s) mientras deba sonar y el tablero muestra la píldora «⚠ La canción no suena · reintentando»; el respaldo a la canción por defecto ahora se decide por lo que debe sonar, no por si ya había arrancado. (4) **Conexión**: el tablero muestra la píldora «Reconectando con el servidor…» en la esquina y, tras **3 s** sin conexión, el letrero central «RECONECTANDO…». El tablero informa por el hub (`InformarSonido`, no es un comando) si activó el sonido; el servidor cuenta las conexiones de tablero por partida, solo en memoria, y pone `VistaStaff.tablero { conectado, sonidoActivo }`: en Más acciones el staff ve «Tablero conectado» / «Sonido activo» (verde) o «Tablero sin conexión» / «Sonido sin activar en la PC» (rojo). Solo informa: **no** pausa la partida ni usa `VigilanteDeConexiones` (esa pausa sigue siendo solo por el staff, R-PAU-04). Diseño aprobado en Figma (páginas «03 Tablero» y «04 Staff», v0.20) |
| D-52 | Aviso para cambiar la pregunta en la muerte súbita (11 dic 2026). Diseño aprobado en Figma (página «04 Staff», frame 228:1018, sección B). Con `ciclosMuerteSubita` vacío (el valor por defecto de D-47), cada 3 ciclos de muerte súbita sin acierto el estado marca `CaraACaraEstado.CambioPendiente` (evento `CambioDePreguntaPedido`) y el staff ve el modal «¿CAMBIAMOS DE PREGUNTA?». `CambiarPreguntaMuerteSubita` usa uno de los 2 reemplazos reservados (misma mecánica que D-47: rota la pareja, `PreguntaCambiada`); `SeguirMuerteSubita` (evento `MuerteSubitaContinuada`) limpia el aviso y reinicia R5, y el conteo sigue, así que vuelve a preguntar 3 ciclos después. Decisiones: (1) mientras hay aviso no hay reloj y `ResponderCara` se rechaza; (2) **si no quedan reemplazos no se pregunta** (no habría qué ofrecer) y la muerte súbita sigue; (3) el aviso solo aplica a la ronda, como la muerte súbita; (4) deshacer la respuesta que disparó el aviso lo quita; Seguir no es una acción propia, así que Deshacer sigue deshaciendo esa última respuesta; (5) el modal no se cierra con Escape: hay que elegir. `VistaStaff.cambioPreguntaPendiente` lo expone; el tablero y el presentador no cambian. El ajuste opcional D-47 se conserva y, si está configurado, cambia solo y no hay aviso |

## Dudas abiertas (historial)

Primera versión de las dudas. Ya están resueltas arriba.

| # | Duda | Propuesta usada |
|---|---|---|
| D-01 | R-PRE-01 dice "en el admin", pero en Navidad no hay admin web. ¿Cómo entran equipos, rondas y multiplicadores, y qué dispara `Preparando → Emparejando`? | Un archivo de configuración junto al CSV, comando `CargarConfiguracion` |
| D-02 | "Ya repetí" lo toca el presentador según el flujo, pero en Navidad el presentador es solo lectura | Lo manda el staff |
| D-03 | Arranque del R5 del cara a cara: el flujo dice "cuando el presentador termina de repetir la pregunta"; el [ADR 0012](adr/0012-fuente-del-cara-a-cara.md) dice que arranca con `MarcarPrimero`. Para el rival no se dice | Arranca con `MarcarPrimero`; el del rival, al resolverse la respuesta del primero. Al reanudar una pausa, 5 s completos |
| D-04 | R-CAC-07: "contesta otra vez dentro de sus 5 s, igual que en los turnos". ¿Reinicia a 5 s o sigue con lo que le quedaba? | Reinicia a 5 s, como R-CTL-06 |
| D-05 | R-ROB-03: ¿qué pasa con el R10 tras una Repetida? | Sigue corriendo, no se reinicia |
| D-06 | ¿"Otra vez" cuenta como un ciclo para el tope de R-CAC-09? R-CAC-02 y R-CAC-11 se solapan tras D19 | No cuenta. Un solo comando `OtraVez`, como en `Comandos.cs` |
| D-07 | R-CAC-09 "la segunda vez, el staff elige": ¿segunda vez en la ronda o en la partida? ¿Elige el equipo con el control o la pregunta? | En la ronda; elige el equipo (`AsignarControl`) |
| D-08 | Dos respuestas distintas con los mismos puntos (el CSV no lo impide). ¿Quién gana el cara a cara? | Sin propuesta. Opciones: gana el primero, o el CSV rechaza puntos repetidos |
| D-09 | Rotación: ¿el puntero del cara a cara (pregunta 9) es independiente del de los turnos (R-CTL-01)? ¿Quién abre los turnos tras ganar el cara a cara? | Independientes; los turnos siguen su propio puntero |
| D-10 | Deshacer cuando la acción había cancelado un reloj: ¿a qué subestado se vuelve? ¿Se puede deshacer dos veces seguidas? ¿`Pausar`/`Reanudar` cuentan como "última acción"? | Al subestado de aviso, sin reloj; no se encadena; pausar no cuenta (sin confirmar) |
| D-11 | Pausa operativa: ¿en qué estados se permite? ¿Un aviso pendiente se conserva al reanudar? | En todo `EstadoDeJuego`; el aviso se conserva |
| D-12 | En Navidad (sin traspaso), ¿cuánta gracia antes de la pausa automática? D9 fija 10 s solo para el traspaso | 10 s |
| D-13 | R-BAN-02 "corrige": ¿solo el equipo o también el monto? `ConfirmarReparto` en `Comandos.cs` no lleva equipo | Solo el equipo: `ConfirmarReparto(equipo?)` |
| D-14 | R-DES-03: ¿de dónde sale la 2.ª pregunta de desempate si solo se reserva 1? ¿Qué pareja juega el desempate? ¿Quién dispara el sorteo? | De los reemplazos que queden; si no hay, `PreguntasAgotadas`. La pareja sigue la fila del cara a cara. El staff toca `LanzarMoneda` |
| D-15 | R-BAN-04: ¿se permiten puntos negativos? ¿El marcador puede quedar bajo cero? | Sin propuesta |
| D-16 | R-PRG-02: ¿con qué criterio se reservan las preguntas al EMPEZAR (orden del CSV o al azar)? ¿El CSV trae la columna `revisada`? | Sin propuesta |
| D-17 | Modo manual: sin ID de regla ni detalle (¿se activa por partida? ¿el tablero muestra relojes?). Y si en `PreguntasAgotadas` no queda ninguna pregunta libre | Asignar un ID (p. ej. `R-GEN-04`) y decidir en el runbook; en el último caso, hoja impresa |
| D-18 | El plan pide "antes del primer evento real" cosas que dependen del admin (quemar el QR, reemplazar dispositivo). Navidad es el primer evento y no tiene admin. También falta saber si el presentador usa PIN | Ver las preguntas abiertas de [08-seguridad.md](08-seguridad.md) |
| D-19 | `desync` con el código: el enum `Fase` no tiene `Emparejando`, `Reglas`, `PreguntasAgotadas`, `EligeControl` ni `Sorteo`; faltan los comandos marcados con * en la sección 1 | Ajustar el código a este documento en el PR que implemente cada regla |
