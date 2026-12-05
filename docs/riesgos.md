# Riesgos

P = probabilidad, I = impacto. Se revisa al cerrar cada fase del [roadmap](01-roadmap.md).

## Riesgos del proyecto

| Riesgo | P/I | Mitigación |
|---|---|---|
| Abandono por planear de más | Alta/Alto | M0 limitado a 2 semanas y F0 jugable en 6 semanas o menos. Con la fecha de Navidad, el [calendario](01-roadmap.md) los reduce a 3 y 7 días |
| Alcance que crece | Alta/Medio | Lista de "no haremos" en la [visión](00-vision.md) y criterios de salida |
| iOS suspende el WebSocket, el audio o el Wake Lock | Alta/Medio | iPhone real desde la F0. En HTTP no hay Wake Lock: el runbook sube el bloqueo de pantalla a 10 min o "nunca" |
| Wi-Fi del lugar o Android sin internet | Media/Alto | Router de pruebas propio, runbook (apagar datos móviles y "Mantener conexión"), laptop del staff de respaldo |
| Fuga de respuestas | Media/Alto | Vista por rol y prueba anti fuga en el CI ([ADR 0009](adr/0009-vistas-por-rol.md)) |
| El evento llega antes de terminar la F1 | Media/Alto | Versión Navidad reducida y **modo manual de respaldo** |
| Marca | Media/Medio | Aviso de "sin afiliación", nada del original, riesgo aceptado en el [ADR 0017](adr/0017-licencia-nombre-y-marca.md) |
| Código de agentes que nadie entiende | Media/Medio | PR pequeños, pruebas primero, revisión propia |
| El staff se cae y no hay traspaso (solo Navidad) | Media/Medio | Pausa automática; al volver, el staff toca "Reanudar" (R-PAU-04) |

## Plan B del evento

Respaldo obligatorio según el plan. Se prepara antes del congelamiento (22 dic) y se prueba en el ensayo.

### Modo manual

- El staff controla todo **sin relojes automáticos**: no hay R5 ni R10 y nada vence solo.
- El resto funciona igual: tablero, X, banco, robo, reparto, marcador y Deshacer.
- Se usa si los relojes fallan o se desfasan, o si el Wi-Fi está inestable y los avisos llegan tarde.
- Detalle y dudas: [reglas, sección 7](03-reglas-del-juego.md#7-modo-manual-respaldo-de-navidad).

### Hoja impresa

- Todas las preguntas reservadas y de reemplazo, con sus respuestas y puntos, en orden.
- Espacio para llevar el marcador a mano por ronda, con el multiplicador.
- Se usa si el servidor, la red o el proyector no funcionan. El presentador lee la hoja y alguien anota.
- La hoja es confidencial: la guarda el staff, nunca a la vista del público.

### Orden de uso (propuesta)

1. Algo falla un momento: la partida queda en pausa (automática o recuperada); se reconecta y el staff toca "Reanudar".
2. Los relojes o la red fallan seguido: **modo manual**.
3. El servidor o el proyector no levantan: **hoja impresa** y marcador a mano, con el último marcador que se vio.
