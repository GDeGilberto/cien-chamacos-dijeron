# Glosario

Términos del juego y técnicos. Las reglas están en [03-reglas-del-juego.md](03-reglas-del-juego.md).

## Juego

| Término | Significado |
|---|---|
| **Partida** | Un juego entre dos equipos: rondas, desempate si hace falta y ganador |
| **Ronda** | Un cara a cara, los turnos del equipo con el control, quizá un robo y el reparto del banco. Por defecto son 4 (R-GEN-01) |
| **Multiplicador** | Lo que multiplica los puntos de la ronda. Por defecto ×1, ×1, ×2, ×3 |
| **Respuesta #1** | La de más puntos de la pregunta. Las respuestas se numeran 1..N de más a menos puntos |
| **Cara a cara** | Duelo al inicio de la ronda para ganar el control. Juegan uno de cada equipo (R-CAC) |
| **Ganar el botón** | Ser el primero en el cara a cara. En Navidad es físico (golpe en la mesa, mano o timbre) y el staff lo marca |
| **"Otra vez"** | El staff no vio quién fue primero o marcó mal: se repite el duelo con la misma pregunta (R-CAC-02, R-CAC-11) |
| **Atajo** | Si el primero da la #1, gana el control sin que conteste el rival (R-CAC-04) |
| **Ciclo** | Cada repetición del cara a cara del desempate cuando fallan los dos. Tope: 3 (R-DES-03). En la ronda ya no hay ciclos: fallar los dos lleva a la muerte súbita (R-CAC-13) |
| **Muerte súbita** | Si fallan los dos en el cara a cara de la ronda, alternan una respuesta cada uno y el primero en acertar se lleva el control (R-CAC-13, D-46) |
| **Pareja** | Los dos jugadores, uno por equipo, que juegan un ciclo del cara a cara |
| **Pregunta de reemplazo** | La que entra al llegar al tope de ciclos. Se reservan 2 por partida |
| **Control** | Derecho de un equipo a contestar por turnos en la ronda. El equipo con el control juega; no puede pasar |
| **Turno** | La oportunidad de un jugador del equipo con el control para dar una respuesta |
| **"Ya repetí"** | Toque que arranca los 5 s del turno (R-CTL-03). No existe en modo manual (R-GEN-04) |
| **Aviso** | Lo que recibe el staff cuando vence un reloj. Nunca decide solo |
| **"Dar más tiempo"** | +5 s, una vez por respuesta del cara a cara o por turno |
| **Revelar** | Voltear una casilla porque la dijeron. Suma al banco |
| **X** | Un error del equipo con el control. Con 3 X hay robo. Los fallos del cara a cara no son X (aunque el tablero también muestre una X grande al fallar, D-39) |
| **Repetida** | Dijeron una respuesta ya revelada. No es X; contestan otra vez |
| **"No está"** | La respuesta dicha no está en el tablero |
| **Robo** | Tras la 3.ª X, el otro equipo da una sola respuesta en 10 s para llevarse el banco (R-ROB) |
| **Banco** | Puntos en juego de la ronda: suma de reveladas × multiplicador. Lo calcula el servidor (R-BAN-01) |
| **Reparto** | Al cerrar la ronda el servidor pasa el banco al marcador de un equipo. El staff solo puede corregir a quién (R-BAN-02) |
| **Restantes** | Las respuestas que no salieron en la ronda. Valen 0. Al cerrar la ronda el staff las muestra en el tablero (MOSTRAR, una o todas) y hasta entonces no se puede pasar a la siguiente (R-BAN-03, D-38) |
| **Fallo (X animada)** | Respuesta fallada que el tablero anima con una X grande: X de turno, "No está" en el cara a cara o robo fallado. El servidor manda un id que solo crece para animarla una sola vez (D-39) |
| **Ajuste de marcador** | Corrección del marcador de una ronda ya repartida, con motivo, registrada en el log (R-BAN-04) |
| **Marcador** | Puntos acumulados de cada equipo en la partida |
| **Desempate** | Cara a cara extra si hay empate al final. Solo decide al ganador (R-DES) |
| **Sorteo** | Moneda animada si el desempate llega al tope de 2 preguntas (R-DES-03) |
| **Abandonada** | Partida terminada a la mitad. Guarda el marcador, sin ganador y fuera del ranking (R-FIN-02) |
| **Ronda de dinero** | Ronda final opcional de 2 jugadores, 5 preguntas y meta de 200. Después de Navidad (R-DIN) |
| **Capitán** | Primer integrante de un equipo; juega el primer cara a cara |

## Roles

| Término | Significado |
|---|---|
| **Staff** | En pantalla se llama **árbitro**; en código, rutas y configuración sigue siendo `Staff`. Persona que controla la partida desde su celular. En Navidad es el único que manda comandos |
| **Presentador** | Persona que lee la pregunta y su guion. En Navidad solo lectura |
| **Tablero** | La pantalla del proyector. Solo muestra; nunca recibe respuestas sin revelar |
| **Admin** | Quien crea el evento y carga preguntas. Después de Navidad |
| **Quién conduce** | 1 o 2 personas. Con 1, la misma presenta y controla (R-GEN-02) |
| **Dueño del control** | El único rol que puede mandar comandos de control en un momento dado. En Navidad, siempre el staff (R-GEN-03) |
| **Traspaso** | Pasar el control al presentador si se cae el staff. Después de Navidad (R-TRA) |
| **"Retomar"** | Botón con el que el staff recupera el control tras un traspaso. Después de Navidad |

## Técnicos

| Término | Significado |
|---|---|
| **Comando** | Intención de un rol (`MarcarX`, `Revelar`…). El servidor lo acepta y produce eventos, o lo rechaza |
| **Evento** | Hecho que ya ocurrió. Se guarda en el log antes de publicarse ([ADR 0003](adr/0003-log-de-acciones-y-deshacer.md)) |
| **Log** | Lista de eventos de la partida, solo se agrega. Con él se reconstruye el estado |
| **`commandId`** | UUID que genera el cliente por cada toque. Si llega dos veces, se aplica una sola ([ADR 0010](adr/0010-concurrencia-dueno-epoca-turnoid.md)) |
| **Época** | Número del dueño del control. Sube con cada cambio de dueño; un comando con época vieja se rechaza |
| **`turnoId` / `faseId`** | Número del turno o fase abiertos. Un comando con uno viejo se rechaza como `TurnoObsoleto` |
| **Rechazo** | Respuesta a un comando inválido: `NoPermitido`, `EstadoInvalido`, `TurnoObsoleto`, `DatosInvalidos`, `PreguntasInsuficientes`. No cambia nada |
| **Reloj (R5, R10)** | Cuenta regresiva del servidor: R5 para una respuesta (5 s), R10 para el robo (10 s) ([ADR 0004](adr/0004-relojes-en-el-servidor.md)) |
| **`RelojVencido`** | Comando que encola el servidor al vencer un reloj, con `timerId` y generación |
| **Generación** | Número de cada arranque de un reloj. Un vencimiento de una generación vieja se descarta |
| **Evento de reloj** | Un `RelojVencido` aceptado. Después de uno ya no se puede deshacer la acción anterior (R-DSH-02) |
| **Deshacer** | Evento compensatorio que revierte la última acción del dueño y cancela sus relojes (R-DSH) |
| **Pausa operativa** | La pone el dueño. Congela los relojes (R-PAU-01) |
| **Pausa del sistema** | Automática (se cayó el staff) o de recuperación. Solo la quita el staff |
| **Pausa recuperada** | Estado tras un reinicio del servidor: la partida se reconstruye desde el log y ningún reloj se dispara solo (R-PAU-05) |
| **Preguntas agotadas** | Estado cuando falta una pregunta y no queda reserva: pausa y el staff elige una a mano (R-PRG-03) |
| **Reserva** | Preguntas apartadas al EMPEZAR: rondas + 2 de reemplazo + 2 de desempate (8 con 4 rondas; +5 de dinero) |
| **Revisada** | Marca de una pregunta apta para jugarse (R-PRG-02) |
| **Vista por rol** | Lo que recibe cada rol, con su propio `seq` ([ADR 0009](adr/0009-vistas-por-rol.md)) |
| **`seq`** | Número de secuencia de la vista de un rol. Si hay un hueco, el cliente pide el estado completo |
| **Modo manual** | Respaldo del evento: el staff controla todo sin relojes automáticos |
| **Prueba anti fuga** | Prueba del CI que verifica que el tablero nunca recibe respuestas sin revelar |
| **`FakeTimeProvider`** | Reloj falso para probar relojes sin esperar |
| **`IFuenteBuzzer`** | Interfaz para conectar después teclado o botones USB al cara a cara |
| **Ventana de 150 ms** | Empate del botón si dos presionan casi a la vez. Sin uso en Navidad (D19) |
| **Desync** | Docs, Figma y código no coinciden. Se abre un issue con esa etiqueta |
