# 0006. SQLite como base de datos

- **Estado:** Borrador
- **Fecha:** 2026-12-05
- **Decisores:** dueño del proyecto (D1)

## Contexto

Una sola instancia ([0002](0002-servidor-autoritativo-actor-por-partida.md)) en un homelab Linux con Docker. Pocas escrituras por segundo (toques del staff y relojes), un log append-only por partida ([0003](0003-log-de-acciones-y-deshacer.md)) y la necesidad de respaldar sin detener la app. Las imágenes no traen shell, así que no se pueden correr comandos dentro del contenedor.

## Opciones consideradas

1. **SQLite con EF Core**, en un archivo en disco local.
2. PostgreSQL en otro contenedor (propuesta de la revisión de la especificación).
3. Archivos JSON o solo memoria.

## Decisión

Opción 1, con estas condiciones:

- `journal_mode=WAL`, `busy_timeout=5000`, `synchronous=NORMAL`, aplicados al abrir cada conexión.
- Volumen en **disco local** del homelab; nunca NFS ni una carpeta de Syncthing.
- Fechas como **epoch en milisegundos** (entero). Versión de fila manual donde haga falta.
- **Respaldo en línea con `VACUUM INTO`** a través del endpoint protegido `/ops/respaldo`. Nunca se copia el archivo con la app corriendo.
- **Migraciones** EF Core revisadas en el PR y aplicadas con un `efbundle` en un servicio de una sola ejecución (`migrate`), nunca al arrancar la app.
- `deploy/update.sh`: revisa `/ops/estado` (se niega si hay partidas activas), pide respaldo, corre `migrate`, levanta la versión fijada por digest.
- Las pruebas de integración usan un **archivo temporal real**, no SQLite en memoria ni el proveedor InMemory.

## Consecuencias

- **+** Cero servicios extra; arranca en milisegundos; un archivo fácil de respaldar.
- **+** Cabe de sobra en la meta de RAM (< 512 MB).
- **−** Un solo escritor a la vez; suficiente para un actor por partida, pero no para varias instancias.
- **−** `synchronous=NORMAL` en WAL puede perder las últimas transacciones si se va la luz (no si solo cae el proceso). Riesgo aceptado para un juego casero.
- **−** EF Core con SQLite tiene limitaciones en migraciones (algunas alteraciones reconstruyen la tabla); se revisan en el PR.

## Confirmación

- Prueba de integración: al abrir una conexión, `PRAGMA journal_mode` devuelve `wal`, `PRAGMA busy_timeout` 5000 y `PRAGMA synchronous` 1 (NORMAL).
- Prueba de integración: `/ops/respaldo` produce un archivo que abre sin errores (`PRAGMA integrity_check` = `ok`) mientras otra tarea escribe.
- Check en el CI: el bundle de migraciones se genera y se aplica sobre una base vacía; `dotnet ef migrations has-pending-model-changes` no reporta cambios.
- Check de despliegue: el volumen de `compose.yaml` apunta a una ruta local, no a un montaje de red.

## Preguntas abiertas

- Dónde se guardan los respaldos de `VACUUM INTO` y cuántos se conservan (va en `11-operacion.md`).
