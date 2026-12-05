# 0009. Qué recibe cada rol: una vista por rol con su propio `seq`

- **Estado:** Borrador
- **Fecha:** 2026-12-05
- **Decisores:** dueño del proyecto

## Contexto

El tablero se proyecta frente a todos. Si en algún momento recibe una respuesta sin revelar, aunque no la pinte, cualquiera puede verla en las herramientas del navegador o en un error, y el juego se arruina. El staff y el presentador sí necesitan ver todas las respuestas. "Cero respuestas vistas antes de tiempo" es una métrica de éxito y la fuga de respuestas es un riesgo Medio/Alto.

## Opciones consideradas

1. **Una vista por rol, proyectada en el servidor**, con un `seq` propio por vista.
2. Mandar el mismo evento a todos y que el tablero oculte lo que no debe mostrar.
3. Una vista por rol pero reutilizando el `seq` del log.

## Decisión

Opción 1.

- El servidor proyecta, para cada evento del log, lo que le toca a cada rol (tablero, staff, presentador) y lo manda solo a su grupo de SignalR.
- **El tablero nunca recibe el texto ni los puntos de una respuesta sin revelar**: ni en eventos, ni en el estado completo al reconectar, ni en errores.
- Cada vista lleva su **propio `seq`** consecutivo. Si se usara el del log, el tablero vería huecos por los eventos ocultos y pediría el estado completo sin parar.
- El cliente aplica solo eventos con `seq` mayor al último; si detecta un hueco, pide el estado completo de su vista.
- El rol se toma de la sesión en el servidor, nunca de un parámetro del cliente.

## Consecuencias

- **+** La fuga se evita por construcción, no por disciplina del frontend.
- **+** Cada cliente detecta huecos con un número simple.
- **−** Hay que escribir una proyección por rol para cada tipo de evento.
- **−** Un evento puede no producir nada para un rol; el `seq` de esa vista no avanza.

## Confirmación

- **Prueba anti fuga en el CI** (desde la F0): se juega un escenario completo (cara a cara, turnos, X, robo, Deshacer, reconexión y estado completo) con una pregunta cuyas respuestas tienen textos centinela únicos; se serializa todo lo enviado al grupo del tablero y se verifica que ningún centinela aparece antes de su evento de revelado.
- Prueba: el `seq` de cada vista es consecutivo sin huecos durante el escenario.
- Prueba: un cliente con sesión de tablero que pide unirse al grupo de staff es rechazado.

## Preguntas abiertas

- Qué ve el tablero al cerrar la ronda con respuestas sin revelar (R-BAN-03 dice que valen 0; ¿se muestran al final o no?). Definir en `03-reglas-del-juego.md`.
