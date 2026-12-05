# 0004. Relojes en el servidor

- **Estado:** Borrador
- **Fecha:** 2026-12-05
- **Decisores:** dueño del proyecto

## Contexto

El juego tiene varios relojes: 5 s del cara a cara, 5 s del turno desde "Ya repetí", 10 s del robo y, después, los de la ronda de dinero. Los celulares pueden dormirse, el tablero puede ir atrasado y en HTTP no hay Wake Lock. Un reloj que vence es un hecho del juego: tiene que ocurrir una sola vez, en orden con los demás comandos, y quedar registrado. Además hay que poder pausar, reanudar y probar todo sin esperar segundos reales.

## Opciones consideradas

1. **Relojes en el servidor con `TimeProvider`**; el vencimiento entra al canal de la partida como un comando más.
2. Relojes en el cliente del staff, que avisa al servidor al vencer.
3. `Task.Delay`/`System.Threading.Timer` directo con `DateTime.UtcNow`.

## Decisión

Opción 1.

- El servidor guarda la **fecha límite en UTC** (epoch ms) y, al pausar, **lo que quedaba**.
- Al vencer, se encola `RelojVencido(timerId, generación)` en el `Channel<Command>` de la partida ([0002](0002-servidor-autoritativo-actor-por-partida.md)) y queda en el log ([0003](0003-log-de-acciones-y-deshacer.md)).
- La **generación** invalida vencimientos viejos: si el reloj se canceló, se reinició o se deshizo la acción que lo inició, el `RelojVencido` con generación anterior se descarta.
- Todo el código usa `TimeProvider` inyectado; las pruebas usan `FakeTimeProvider`.
- Tras un reinicio la partida queda en pausa recuperada: **ningún reloj se dispara solo** (R-PAU-05).
- El cliente muestra la fecha límite del servidor tal cual (F0). La medición del desfase tipo NTP entra en F1.

## Consecuencias

- **+** Un solo orden para comandos y vencimientos; nada de "la X llegó al mismo tiempo que el reloj".
- **+** Pruebas deterministas y rápidas avanzando el reloj falso.
- **+** El vencimiento queda en el log y Deshacer puede respetarlo (R-DSH-02).
- **−** En F0 el conteo del tablero puede verse corrido si la hora de la PC difiere de la del servidor; se mitiga en F1.
- **−** Hay que manejar con cuidado la generación en cada cancelación y Deshacer.

## Confirmación

- Prueba unitaria con `FakeTimeProvider`: avanzar 5 s tras "Ya repetí" produce exactamente un `RelojVencido` y el aviso al staff (R-CTL-03, R-CTL-04: no marca la X solo).
- Prueba: cancelar o deshacer un reloj y luego avanzar el tiempo no produce efecto (generación vieja descartada).
- Prueba: pausar con 3 s restantes, avanzar 60 s, reanudar; el reloj vence a los 3 s.
- Prueba de reinicio: partida con reloj activo → reconstrucción → estado `PausaRecuperada` y ningún vencimiento tras avanzar el tiempo.
- Check en el CI: no hay `DateTime.Now`, `DateTime.UtcNow` ni `Task.Delay` con tiempo de juego en Domain ni Application (analizador o búsqueda).

## Preguntas abiertas

- R-PAU-02 (relojes al reanudar) sigue con ❓ en el índice. La pregunta 11 recomienda: el turno vuelve a esperar "Ya repetí" y el robo sigue con lo que quedaba, con un mínimo de 5 s. D18 aceptó las recomendaciones; falta pasarlo como regla Given/When/Then.
