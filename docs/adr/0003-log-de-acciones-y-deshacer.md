# 0003. Log de acciones append-only, Deshacer por evento compensatorio, sin snapshots

- **Estado:** Borrador
- **Fecha:** 2026-12-05
- **Decisores:** dueño del proyecto

## Contexto

La partida tiene que sobrevivir a un reinicio del contenedor (volver en pausa recuperada en menos de 10 s) y el staff necesita **Deshacer** su último toque equivocado frente al público. Ningún cliente debe ver un evento que luego no exista en disco. Una partida dura del orden de cientos de acciones, no millones.

## Opciones consideradas

1. **Log append-only** de eventos por partida; primero se guarda y luego se publica (commit-then-publish); el estado se reconstruye repitiendo el log; Deshacer agrega un **evento compensatorio**.
2. Log con snapshots cada N acciones o al cerrar ronda (propuesta de la revisión de la especificación).
3. Guardar solo el estado actual (fila mutable) y Deshacer restaurando una copia anterior.

## Decisión

Opción 1, sin snapshots en v1. La pregunta jugada sí se copia a la ronda, para que la repetición no dependa del banco de preguntas.

> **Nota (D-34):** la partida guarda su copia de config y preguntas al crearse; el log + esa copia bastan para reconstruir. Los eventos solo llevan ids de pregunta, así que reconstruir con el CSV actual (que pudo cambiar) daría otro estado.

- **Orden:** el actor ([0002](0002-servidor-autoritativo-actor-por-partida.md)) escribe los eventos en SQLite dentro de una transacción y solo después de confirmarla los publica a los clientes.
- **Nunca se edita ni se borra** una fila del log.
- **Deshacer** (R-DSH-01 a R-DSH-04): solo la **última acción del dueño**, dentro de la ronda abierta y si **no hay eventos de reloj después** ni un reparto confirmado. Agrega un evento compensatorio y cancela los relojes que esa acción inició (por ejemplo, el robo al deshacer la 3.ª X). No hay rehacer. Las tres pantallas muestran un aviso de 3 s. En pausa no hay Deshacer (R-PAU-03).

## Consecuencias

- **+** Historial completo y auditable de la partida; sirve para depurar después del evento.
- **+** Deshacer no reescribe historia: el log sigue siendo la verdad.
- **+** Menos código que snapshots: una sola ruta de reconstrucción.
- **−** Reconstruir repite todo el log. Aceptable con partidas de cientos de eventos; se mide en la prueba de reinicio.
- **−** Cada tipo de evento necesita su compensación o una regla explícita de "no se puede deshacer".
- **−** Si la escritura falla, el comando falla y nadie ve el cambio (es lo deseado, pero el staff debe recibir el error).

## Confirmación

- Prueba de escenario: tras N comandos, reconstruir desde el log da un estado idéntico (comparación estructural) al que había en memoria.
- Prueba de integración con un publicador espía: si la transacción de SQLite falla, el publicador no recibe ningún evento.
- Pruebas de Deshacer: deshacer la 3.ª X vuelve a `Control` y cancela el reloj del robo; deshacer después de un `RelojVencido` se rechaza; deshacer en pausa se rechaza.
- Check: no existe ningún `UPDATE` ni `DELETE` sobre la tabla del log en el código (búsqueda en el CI).

## Preguntas abiertas

- R-DSH-01 sigue marcada con ❓ en el índice de reglas: ¿el presentador como dueño puede deshacer? La pregunta 12 recomienda que sí y D18 aceptó las recomendaciones, pero el traspaso de control queda para después de Navidad; confirmar si aplica en v1.
- Esquema exacto de la tabla del log (columnas e índices únicos): se define en `07-modelo-de-datos.md`.
