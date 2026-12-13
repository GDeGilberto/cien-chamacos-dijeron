# Registro de decisiones de arquitectura (ADR)

Formato MADR 4 corto, en español. Cada ADR tiene Contexto, Opciones consideradas, Decisión, Consecuencias y **Confirmación** (cómo se verifica con una prueba o un check).

- Durante la F0 los ADR son **borradores**: la rebanada existe para validarlos. Se aceptan al cerrarla.
- Un ADR **aceptado no se edita**: se reemplaza con otro nuevo que lo marque como "Reemplazado por".
- Estados posibles: Borrador, Aceptado, Rechazado, Reemplazado.
- 0000 y 0001 (cómo se escriben los ADR) viven en `CONTRIBUTING.md`.

## Índice

| ADR | Título | Estado | Fecha |
|---|---|---|---|
| [0002](0002-servidor-autoritativo-actor-por-partida.md) | Servidor autoritativo con un actor por partida y una sola instancia | Borrador | 2026-12-05 |
| [0003](0003-log-de-acciones-y-deshacer.md) | Log de acciones append-only, Deshacer por evento compensatorio, sin snapshots | Borrador | 2026-12-05 |
| [0004](0004-relojes-en-el-servidor.md) | Relojes en el servidor | Borrador | 2026-12-05 |
| 0005 | Recuperación tras reinicio | Pendiente (F0) | — |
| [0006](0006-sqlite.md) | SQLite como base de datos | Borrador | 2026-12-05 |
| 0007 | SignalR: reconexión, versión y sobre de mensajes | Pendiente (F0) | — |
| 0008 | Contratos C# → TypeScript | Pendiente (F0) | — |
| [0009](0009-vistas-por-rol.md) | Qué recibe cada rol: una vista por rol con su propio `seq` | Borrador | 2026-12-05 |
| [0010](0010-concurrencia-dueno-epoca-turnoid.md) | Concurrencia: `commandId`, dueño, época y `turnoId` | Borrador | 2026-12-05 |
| 0011 | Traspaso de control | Pendiente (F1) | — |
| [0012](0012-fuente-del-cara-a-cara.md) | Fuente del cara a cara: el staff marca quién fue primero | Borrador | 2026-12-05 |
| 0013 | Emparejamiento | Pendiente (F1) | — |
| 0014 | HTTPS y red del evento | Pendiente (F0) | — |
| 0015 | Proveedor de IA | Pendiente (F2) | — |
| 0016 | Encuesta previa | Pendiente (F4) | — |
| [0017](0017-licencia-nombre-y-marca.md) | Licencia, nombre y marca | Borrador | 2026-12-05 |
| [0018](0018-salas-codigos-por-rol-y-cuentas.md) | Juegos propios: códigos por rol, cuentas y proyector vinculado | Borrador | 2026-12-12 |

Seguridad: ver [08-seguridad.md](../08-seguridad.md).
