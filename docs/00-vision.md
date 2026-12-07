# Visión

**Cien Chamacos Dijeron** es un juego de encuestas en vivo para fiestas familiares. Parodia casera, sin afiliación con ningún programa de televisión.

## Problema

Queremos jugar un concurso de encuestas en la posada del 24 de diciembre de 2026, con un tablero de verdad en el proyector. Hoy eso se hace con hojas, cartulinas o una presentación. Así:

- Alguien tiene que llevar el marcador a mano y se equivoca.
- Las respuestas se ven antes de tiempo.
- No hay relojes, X, robo ni efectos que se vean desde el fondo de la sala.
- Depende de internet o de herramientas que no son para esto.

## Usuarios

| Rol | Dispositivo | Qué hace |
|---|---|---|
| **Staff** | Celular | Controla la partida: marca quién ganó el botón, revela, marca X, reparte el banco, pausa y deshace |
| **Presentador** | Celular | Lee la pregunta y su guion. En Navidad no controla nada |
| **Tablero** | PC Windows con Chrome en kiosco, al proyector | Lo ve el público: casillas, X, banco, marcador y relojes. Solo muestra |
| **Capitanes y equipos** | Ninguno | Ganan el botón en físico (golpe, mano o timbre) y contestan en voz alta |
| **Admin** | PC | Crea el evento y carga preguntas. Llega después de Navidad; en Navidad las preguntas entran por CSV |

Quién conduce (1 o 2 personas) es configurable: con 1, la misma persona presenta y controla.

## Qué es éxito

Métricas del plan técnico (sección 14):

- Ninguna parada de más de 30 s.
- 100 % de reconexiones automáticas en menos de 3 s.
- Cero errores de marcador y cero respuestas vistas antes de tiempo.
- Menos de 15 minutos desde que llegas al lugar hasta EMPEZAR.
- Un staff no técnico lo opera tras 5 minutos de explicación.
- El tablero se lee desde el fondo de la sala.
- El público pide otra partida.
- El proyecto sigue activo 3 meses después del primer evento.

## No haremos

**En la versión Navidad:**

- Traspaso de control al presentador ni "Retomar". Si el staff se cae, la partida espera en pausa.
- Admin web, generación de preguntas con IA, ranking ni ronda de dinero.
- Botones USB ni teclado para el cara a cara: el staff marca quién fue primero.
- Animaciones elaboradas. (El sonido sí entra: efectos y música sintetizados con Web Audio, solo en el tablero; ver `web/src/app/core/sonido`.)
- HTTPS: va por HTTP en la red local del evento.

**Nunca:**

- Nada del programa original: ni logos, ni música, ni efectos.
- Exponer el juego a internet sin HTTPS.
- Desplegar mientras hay una partida o un evento en curso.
- Mostrar en el tablero una respuesta sin revelar.
- UI optimista: la pantalla cambia cuando el servidor confirma.
- Datos de ejemplo reales: siempre ficticios.
- Torneos de eliminación directa.

Ver también: [roadmap](01-roadmap.md), [riesgos](riesgos.md) y [reglas](03-reglas-del-juego.md).
