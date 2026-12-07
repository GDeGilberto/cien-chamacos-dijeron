# Arquitectura

Alcance: versión Navidad (F0 + lo indispensable de F1). Decisiones en [ADR](adr/README.md).

## Contexto (C4 nivel 1)

```mermaid
flowchart LR
  staff[Staff<br/>celular] -- comandos --> srv
  pres[Presentador<br/>celular, solo lectura] -. vista .- srv
  tab[Tablero<br/>PC Windows, Chrome kiosco] -. vista .- srv
  srv[Servidor del juego<br/>homelab Linux, Docker] --- db[(SQLite<br/>volumen local)]
  csv[[preguntas.csv]] --> srv
```

Todo corre en la red del router de pruebas, por HTTP, sin internet.

## Contenedores (C4 nivel 2)

| Pieza | Tecnología | Responsabilidad |
|---|---|---|
| `web/` | Angular 22, signals, `@microsoft/signalr` | Una app con rutas `/tablero`, `/staff`, `/presentador`. Sin UI optimista |
| `src/Api` | ASP.NET Core 10 | Hub SignalR `/hub/juego`, REST `/api/*`, `/ops/*`, sirve la app Angular compilada |
| `src/Application` | C# | Actor por partida, permisos, sesiones, orquesta log → relojes → publicación |
| `src/Domain` | C# puro | Motor de reglas (`IMotor`) y proyección a vistas (`IProyector`) |
| `src/Infrastructure` | EF Core + SQLite, `TimeProvider` | Log de eventos, relojes, CSV de preguntas |

Dependencias: `Api → Infrastructure → Application → Domain`. El Domain no depende de nadie.

## Flujo de un comando

```mermaid
sequenceDiagram
  participant S as Staff (web)
  participant H as Hub SignalR
  participant A as Actor de la partida
  participant M as Motor (Domain)
  participant L as Log (SQLite)
  participant R as Relojes
  participant P as Publicador
  S->>H: Enviar({tipo, payload, commandId, turnoId})
  H->>A: encola (Channel)
  A->>L: ¿commandId ya procesado?
  A->>M: Decidir(estado, comando, ahora)
  M-->>A: eventos + órdenes de reloj | rechazo
  A->>L: Agregar(eventos) en transacción
  A->>R: programar / cancelar
  A->>P: publicar vistas por rol
  P-->>S: Vista (staff)
  H-->>S: ResultadoComando
```

1. **Un actor por partida** (`Channel<Comando>`): los comandos de una partida se procesan de uno en uno. Una sola instancia del servidor (ADR 0002).
2. **Primero se guarda, luego se publica** (ADR 0003). Si el guardado falla, nadie ve un estado que no existe.
3. **Relojes en el servidor** (ADR 0004): `TimeProvider` programa la fecha límite; al vencer encola `RelojVencido(timerId, generación)`. Un reloj de generación vieja se ignora.
4. **Vistas por rol** (ADR 0009): el tablero nunca recibe texto ni puntos de casillas sin revelar.

## Motor

`IMotor` es puro. El estado se reconstruye plegando los eventos del log con `Aplicar`. Invariante probada en el CI:

```
estadoNuevo == Decidir(s, c).Eventos.Aggregate(s, Aplicar)
reconstruir(log) == estado en memoria
```

## Máquina de estados

La versión detallada, con el ID de regla en cada transición, está en [03-reglas-del-juego.md](03-reglas-del-juego.md). Resumen:

```mermaid
stateDiagram-v2
  [*] --> Preparando
  Preparando --> CaraACara: EmpezarPartida (R-PRE-03)
  CaraACara --> Control: gana el control (R-CAC-05, 06, 12)
  Control --> Control: acierto / X 1-2 / repetida
  Control --> Robo: 3.ª X (R-CTL-07)
  Control --> FinRonda: todas reveladas; el servidor reparte (R-CTL-08, R-BAN-02)
  Robo --> FinRonda: responde o vence; el servidor reparte el banco al cerrar (R-ROB-04, 05, R-BAN-02)
  FinRonda --> CaraACara: SiguienteRonda (con las restantes ya mostradas; ConfirmarReparto solo corrige)
  FinRonda --> Desempate: última ronda empatada (R-DES-01)
  FinRonda --> Terminada: última ronda (R-FIN-01)
  Desempate --> Terminada: resuelto o volado (R-DES-03)
  Preparando --> Abandonada: TerminarPartida
  CaraACara --> Abandonada: TerminarPartida (R-FIN-02)
  Control --> Abandonada
  Robo --> Abandonada
  FinRonda --> Abandonada
```

La **pausa** es una capa encima de cualquier fase no terminal: congela el reloj y bloquea los comandos de juego (R-PAU-01 a 05).

## Recuperación tras reinicio

Al arrancar, `IServicioDePartidas.RecuperarAsync` lee las partidas activas, reconstruye su estado y llama a `IMotor.Recuperar`, que deja la partida en **pausa recuperada** sin relojes. El staff la reanuda. Meta: menos de 10 s.

## Frontend

```
web/src/app/
  core/        conexión SignalR, sesión, reloj, textos es-MX
  shared/ui/   casilla, marcador, botón, reloj, aviso, logo
  features/
    tablero/     escenario 1920×1080 escalado
    staff/       controles, botones de 48 px como mínimo, pointerdown
    presentador/ guion, tema crema
```

- Cada ruta tiene un `canMatch` que exige sesión del rol (menos el tablero, que entra con el código de la partida).
- El estado llega completo en cada vista (no hay parches). La pantalla solo renderiza la última vista con `seq` mayor.
- Al perder la conexión: banner "Reconectando…" y botones bloqueados hasta recibir una vista nueva.

## Despliegue

Una imagen Docker (backend + app Angular compilada en `wwwroot`). Volumen `/data` con `juego.db` y `preguntas.csv`. Detalle en `deploy/`.
