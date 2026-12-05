# Backlog del backend

Hallazgos de la revisión independiente del backend que se decidió **no** corregir antes de integrar `feat/backend-tiempo-real`. Los corregidos (I1, I2, M1, M3, M4, M5, M6, M9, M10) están en el historial de `main`.

| Id | Título | Severidad | Estado |
|---|---|---|---|
| M2 | El límite de PIN es solo por IP; falta un límite global por rol | Menor | Abierto |
| M7 | Vista vieja posible justo después de arrancar (carrera entre `Unirse` y la primera publicación) | Menor | Abierto |
| M8 | Cambiar el PIN no cierra las sesiones abiertas | Menor | Abierto |
| M11 | La imagen no tiene `HEALTHCHECK` | Menor | Abierto |

## M2 · Límite de PIN solo por IP

`docs/08-seguridad.md` (A3) pide el límite "por IP y por partida". Con un PIN de 4 dígitos, quien tenga varias IP (por ejemplo, direcciones IPv6 temporales) multiplica sus intentos.
**Propuesta:** sumar un límite global por rol (por ejemplo, 30 fallos por 10 minutos entre todas las IP).

## M7 · Vista vieja tras arrancar

En `PublicadorSignalR.VistaActual`, si todavía no hay nada en `_ultimas` y el actor publica a la vez que un `Unirse` (que leyó el estado antes), puede quedar guardada la vista anterior con un `seq` mayor.
**Propuesta:** proyectar dentro del actor, o comparar contra `estado.Version` antes de guardar.

## M8 · El PIN nuevo no cierra sesiones

La cookie solo lleva el rol y dura 12 h con renovación.
**Propuesta:** agregar a la cookie una huella del PIN, o rotar las llaves de Data Protection cuando cambie el PIN. Mientras tanto, reiniciar el servidor con llaves nuevas.

## M11 · Sin `HEALTHCHECK`

La imagen chiseled no trae `curl`. Es aceptable porque `update.sh` revisa `/salud`, pero Docker no reinicia un contenedor colgado.
**Propuesta:** un `HEALTHCHECK` con un subcomando de la propia app, o un chequeo externo en el homelab.
