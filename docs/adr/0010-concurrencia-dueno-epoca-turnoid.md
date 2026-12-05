# 0010. Concurrencia: `commandId`, dueño, época y `turnoId`

- **Estado:** Borrador
- **Fecha:** 2026-12-05
- **Decisores:** dueño del proyecto

## Contexto

En el Wi-Fi del evento un toque puede llegar dos veces (reintento tras reconexión) o tarde (el staff tocó "X" pensando en el turno anterior). También hay un solo dueño del control (R-GEN-03) y, después de Navidad, traspaso al presentador (D9). Una versión global de la partida rechazaría comandos válidos cada vez que avanza un reloj o llega otro evento irrelevante.

## Opciones consideradas

1. **`commandId` idempotente + validación contra `turnoId`/`faseId` y la época del dueño.**
2. Concurrencia optimista con `versionEsperada` global (propuesta de la revisión de la especificación).
3. Sin control: el último comando gana.

## Decisión

Opción 1. Cada comando lleva `commandId` (UUID generado por el cliente), la **época** del dueño y el `turnoId` o `faseId` al que se refiere. El actor ([0002](0002-servidor-autoritativo-actor-por-partida.md)) valida en este orden:

1. **`commandId` primero:** si ya se procesó, devuelve el mismo resultado anterior sin volver a aplicarlo.
2. **Rol y dueño:** quien manda debe tener permiso para ese comando y, si es de control, ser el dueño actual.
3. **Época:** debe coincidir con la época vigente del dueño. Cada cambio de dueño incrementa la época; los comandos del ex dueño se rechazan (R-TRA-05).
4. **`turnoId`/`faseId`:** debe coincidir con el turno o la fase abiertos; si no, se rechaza como obsoleto.

Un rechazo devuelve un error tipado y el estado actual de la vista; el cliente no reintenta solo.

## Consecuencias

- **+** Un doble toque o un reintento no marca dos X.
- **+** Un toque tardío de un turno ya cerrado no afecta al siguiente.
- **+** Lo que no tiene que ver con el comando (un reloj de otra fase) no lo invalida.
- **−** Hay que guardar los `commandId` procesados de la partida (viven en el log, [0003](0003-log-de-acciones-y-deshacer.md)).
- **−** Cada comando debe declarar a qué turno o fase pertenece; más campos en el contrato.

## Confirmación

- Prueba: mandar dos veces el mismo `MarcarX` con igual `commandId` produce una sola X y la segunda respuesta es idéntica a la primera.
- Prueba: un `MarcarX` con el `turnoId` anterior tras avanzar el turno se rechaza con error de obsoleto.
- Prueba: un comando con época vieja se rechaza (aunque el traspaso sea posterior a Navidad, la época existe desde la F0).
- Prueba de la matriz estado × comando × rol en `06-contratos.md`: cada celda prohibida devuelve rechazo.

## Preguntas abiertas

- ¿Cuánto tiempo se recuerdan los `commandId` (toda la partida o una ventana)? El plan dice "se revisa primero", no el alcance.
- Catálogo de códigos de error: se define en `06-contratos.md`.
