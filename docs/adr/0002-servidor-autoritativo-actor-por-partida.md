# 0002. Servidor autoritativo con un actor por partida y una sola instancia

- **Estado:** Borrador
- **Fecha:** 2026-12-05
- **Decisores:** dueño del proyecto

## Contexto

Tres dispositivos tocan la misma partida al mismo tiempo: el tablero (PC Windows, Chrome en kiosco, solo pantalla), el celular del staff (controla) y el celular del presentador (guion). Los comandos pueden llegar casi juntos, por ejemplo una X y un reloj que vence, o el staff tocando dos veces. Si cada cliente calcula el estado, el marcador se desincroniza. El evento corre en un solo homelab (i5 8.ª gen, Docker, amd64) en la LAN del router de pruebas, sin internet.

## Opciones consideradas

1. **Servidor autoritativo con un `Channel<Command>` por partida** (un lector, procesa en orden) y una sola instancia del servicio.
2. Servidor autoritativo con candados (`lock`/`SemaphoreSlim`) por partida y concurrencia optimista contra una versión global.
3. Estado en el cliente (el staff) y el servidor solo reenvía.

## Decisión

Opción 1. El servidor es la única fuente de verdad. Cada partida tiene un actor: un `Channel<Command>` con un solo consumidor que toma un comando a la vez, lo valida, llama al Domain (motor puro que recibe un comando y devuelve eventos y relojes a programar), persiste y publica. Los vencimientos de reloj entran al mismo canal (ver [0004](0004-relojes-en-el-servidor.md)). Se despliega **una sola instancia**; no hay backplane de SignalR ni réplicas.

Capas: Domain (motor), Application (comandos, permisos, dueño), Infrastructure (SQLite, `TimeProvider`), Api (REST y hub).

## Consecuencias

- **+** El orden es total dentro de la partida: no hay carreras entre comandos ni con los relojes.
- **+** El Domain es puro y se prueba sin red, sin base de datos y sin reloj real.
- **+** Sin UI optimista en el cliente: lo que se ve es lo que el servidor confirmó.
- **−** No escala horizontalmente. Aceptable: un evento, una casa, una máquina.
- **−** Si el proceso cae, la partida se pierde de memoria y se reconstruye desde el log (ADR 0005, F0).
- **−** Un comando lento (por ejemplo una escritura a disco atorada) frena la partida completa. Mitigado por `busy_timeout` y la meta de p95 < 150 ms.

## Confirmación

- Prueba de integración: 100 comandos concurrentes contra la misma partida desde varias tareas; el log queda con `seq` consecutivo sin huecos ni duplicados y el estado final es el mismo que al aplicarlos en serie.
- Prueba de arquitectura (NetArchTest o equivalente): el proyecto Domain no referencia Infrastructure, Api, EF Core ni SignalR.
- Check de despliegue: `compose.yaml` declara una sola réplica del servicio del juego y no hay backplane configurado.

## Preguntas abiertas

- Ninguna para la versión Navidad.
