# Pruebas de carga

Herramienta: `tools/PruebaDeCarga`. Crea partidas, les conecta tableros y un staff, manda comandos sin parar y mide cuánto tarda cada cambio en llegar a todos los tableros.

## Cómo correrla

Contra un servidor de pruebas, **nunca contra producción** (deja partidas abandonadas en su historial). El servidor necesita los topes de conexiones apagados (`Juego__MaxConexionesPorIp=0` y `Juego__MaxConexiones=0`), porque todas salen de la misma IP.

```bash
PIN_STAFF=<pin> dotnet run -c Release --project tools/PruebaDeCarga -- \
  --url http://<servidor>:<puerto> --partidas 20 --tableros 50 --segundos 20
```

Opciones: `--partidas` (5; máximo `Juego__MaxPartidasActivas`), `--tableros` por partida (20), `--segundos` (30), `--cada-ms` entre comandos (500). Termina con código 1 si algo falló.

## Resultados (12 dic 2026)

Servidor y herramienta en la misma PC de desarrollo (Windows, sin Docker ni red de por medio), 20 s por tanda:

| Partidas x tableros | Conexiones | Demora mediana / p95 / p99 | Memoria máxima del servidor |
|---|---|---|---|
| 1 x 10 | 11 | 6 / 44 / 287 ms | 137 MB |
| 20 x 50 | 1020 | 4 / 34 / 142 ms | 229 MB |
| 20 x 100 | 2020 | 6 / 54 / 133 ms | 289 MB |

Sin fallas. Con esto, los topes por defecto (20 partidas, 500 conexiones) quedan lejos del límite de 512 MB del contenedor.

**Falta** repetirla en el homelab (ambiente de desarrollo) y a través del túnel: estos números no incluyen su CPU ni la red.
