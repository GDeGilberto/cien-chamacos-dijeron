# Operación: desplegar, actualizar y respaldar

Cómo se corre el juego en el homelab (Linux amd64 con Docker). Decisiones en [ADR 0002](adr/0002-servidor-autoritativo-actor-por-partida.md) (una sola instancia) y [ADR 0006](adr/0006-sqlite.md) (SQLite, migraciones y respaldos).

## Piezas

| Pieza | Qué es |
|---|---|
| `Dockerfile` | Multi-stage: compila la app Angular (node 24), publica el backend (.NET 10) y arma dos imágenes chiseled, sin shell y con usuario sin privilegios (UID 1654): `final` (el juego) y `migrate` (bundle de migraciones EF) |
| `deploy/compose.yaml` | Servicio `juego` (una réplica, puerto `${JUEGO_PUERTO}:8080`, volumen `${JUEGO_DATOS}:/data`, sistema de archivos de solo lectura) y servicio `migrate` de una sola ejecución |
| `deploy/.env` | Puerto, PINs, `OPS_CLAVE` e imágenes. Se copia de `deploy/.env.example`. **No se sube al repo** |
| `deploy/update.sh` | Actualiza de forma segura (ver abajo) |
| `deploy/actualizar-auto.sh` + `deploy/systemd/` | Actualización automática por pull: la corre un timer cada 5 min ([Despliegue continuo](#despliegue-continuo)) |
| `deploy/preguntas-ejemplo.csv` | 12 preguntas ficticias para ensayar |

## El volumen `/data`

| Ruta | Contenido |
|---|---|
| `/data/juego.db` (+ `-wal`, `-shm`) | La base SQLite: partidas y log de eventos |
| `/data/preguntas.csv` | Las preguntas de la noche |
| `/data/respaldos/` | Respaldos `VACUUM INTO`; se conservan los **últimos 10** |
| `/data/llaves/` | Llaves de Data Protection que firman la cookie de sesión. Así el staff no tiene que volver a meter su PIN tras un reinicio |

- Va en **disco local** del homelab. Nunca NFS ni una carpeta de Syncthing (SQLite en WAL se corrompe en red).
- La imagen corre como UID 1654: la carpeta debe ser suya.
- **Nunca copies `juego.db` con el juego corriendo.** Para respaldar usa `/ops/respaldo`.

## Formato del CSV de preguntas

```
id,categoria,pregunta,respuesta1,puntos1,respuesta2,puntos2,...,respuesta8,puntos8
P01,Posada,Nombra algo que se come en una posada mexicana,Tamales,30,Buñuelos,16,Ponche,12,...
```

- UTF-8, separado por comas; los campos con comas o comillas van entre comillas dobles (`"Tamales, verdes"`).
- De 3 a 8 respuestas por pregunta (R-PRG-01). Las columnas sobrantes van vacías.
- Puntos enteros positivos y **sin repetir** dentro de una pregunta (D-08).
- El orden en el archivo no importa: el servidor ordena por puntos y numera 1..N.
- Una pregunta inválida se descarta y queda en el log del contenedor con su número de línea; las demás se usan.
- El CSV se lee al crear cada partida: se puede corregir sin reiniciar.

## Primera instalación

```bash
git clone <repo> cien-chamacos && cd cien-chamacos/deploy
cp .env.example .env            # llena PIN_STAFF, PIN_PRESENTADOR y OPS_CLAVE
mkdir -p data
cp preguntas-ejemplo.csv data/preguntas.csv   # o el CSV real
sudo chown -R 1654:1654 data
./update.sh --primera-vez       # construye, migra y levanta
```

Abre `http://<ip-del-homelab>:<JUEGO_PUERTO>/` desde un dispositivo en el router del evento.

## Actualizar

```bash
cd cien-chamacos && git pull
deploy/update.sh
```

`update.sh` hace, en orden:

1. Llama `GET /ops/estado` y **se niega si hay partidas activas**. Termina la partida antes de actualizar.
2. Pide un respaldo con `POST /ops/respaldo` y muestra el archivo. Si falla, no sigue.
3. Si `JUEGO_IMAGEN` está definida (imagen de GHCR por tag o por digest), hace `pull`; si no, construye con el Dockerfile.
4. Detiene `juego`, corre `docker compose run --rm migrate` (las migraciones nunca se aplican al arrancar la app) y levanta la versión nueva.
5. Espera hasta 30 s a que `/salud` responda.

Antes de empezar se niega si `OPS_CLAVE` está vacía o sigue siendo la del ejemplo (`cambia-esta-clave`). Lee el `.env` sin ejecutarlo y le quita los `\r` si se editó en Windows.

> **Riesgo de carrera:** entre la revisión de `/ops/estado` y el `stop` pasan unos segundos (más el build, si no hay imagen por digest). Si en ese rato alguien crea una partida o toca EMPEZAR, el script no lo ve: la partida se detiene a media actualización y vuelve en pausa recuperada con la versión nueva (R-PAU-05). No actualices durante el evento y avisa al staff antes de correr el script. Con imágenes fijadas por digest la ventana es más corta, porque el `pull` es rápido.

## Despliegue continuo

Modelo **pull**: GitHub publica la imagen y el homelab la jala. GitHub nunca entra al homelab (sin runner propio, sin SSH, sin secretos en el repo, sin puertos abiertos a internet). Amenazas en [Seguridad, A13](08-seguridad.md).

```
PR -> CI (y "Docker (PR)" si toca Dockerfile/deploy/src) -> squash a main -> CI en main
   -> "Publicar imagen" -> GHCR (:sha-<corto> y :latest) -> el timer del homelab la detecta -> update.sh
```

1. **PR.** Corre el CI. Si el PR toca `Dockerfile`, `deploy/`, `src/` o dependencias, el workflow `Docker (PR)` construye las dos imágenes sin publicar; así una rotura del Dockerfile se ve antes de fusionar (no es un check requerido).
2. **Publicar.** Al terminar el CI en `main` con éxito, `.github/workflows/publicar.yml` construye el mismo commit y publica `ghcr.io/gdegilberto/cien-chamacos-dijeron` y `...-migrate` con los tags `sha-<7 caracteres>` y `latest` (linux/amd64), usando solo `GITHUB_TOKEN`. También se puede lanzar a mano (`workflow_dispatch`, solo desde `main`).
3. **Jalar.** `deploy/actualizar-auto.sh` baja `latest`, compara con la imagen del contenedor y, si hay una nueva **y no hay partidas activas**, corre `update.sh` (respaldo, migrate, arranque, `/salud`). Con partida activa no hace nada y reintenta en el siguiente ciclo. Un `flock` evita ejecuciones solapadas y todo queda en el journal.

### Primera vez (pasos manuales del dueño)

1. **Hacer público el paquete en GHCR.** Los paquetes nacen privados. Tras la primera publicación: GitHub, perfil, *Packages*, `cien-chamacos-dijeron` y `cien-chamacos-dijeron-migrate`, *Package settings*, *Danger Zone*, *Change visibility*, *Public*. Así el homelab hace `pull` sin credenciales ni tokens guardados. Verifica sin sesión: `docker pull ghcr.io/gdegilberto/cien-chamacos-dijeron:latest`. (Si el paquete queda sin vincular al repo, en *Package settings* conéctalo a este repo.)
2. **Poner las imágenes en `deploy/.env`** (ver `deploy/.env.example`):
   ```
   JUEGO_IMAGEN=ghcr.io/gdegilberto/cien-chamacos-dijeron:latest
   MIGRATE_IMAGEN=ghcr.io/gdegilberto/cien-chamacos-dijeron-migrate:latest
   ```
   Sin esas variables el compose sigue construyendo localmente con el Dockerfile.
3. **Instalar y activar el timer** (ajusta `User=` y las rutas de los dos archivos):
   ```bash
   sudo cp deploy/systemd/cien-chamacos-actualizar.{service,timer} /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now cien-chamacos-actualizar.timer
   systemctl list-timers cien-chamacos-actualizar.timer
   journalctl -u cien-chamacos-actualizar.service -f      # log
   ```
   Prueba manual: `deploy/actualizar-auto.sh`. Con cron sirve igual: `*/5 * * * * /ruta/deploy/actualizar-auto.sh >> /var/log/cien-chamacos-actualizar.log 2>&1`.

### Rollback por tag

Cada commit de `main` deja su imagen `sha-<7 caracteres>` (el SHA corto del commit, visible en la pestaña *Actions* o en `git log`). Para volver a una versión anterior:

```bash
sudo systemctl disable --now cien-chamacos-actualizar.timer   # que no la pise con :latest
# en deploy/.env, fija ambas imágenes al mismo tag:
#   JUEGO_IMAGEN=ghcr.io/gdegilberto/cien-chamacos-dijeron:sha-abc1234
#   MIGRATE_IMAGEN=ghcr.io/gdegilberto/cien-chamacos-dijeron-migrate:sha-abc1234
deploy/update.sh                                              # respalda, migra y arranca esa versión
```

Las migraciones solo avanzan: si la versión mala trajo una migración, volver a una imagen anterior no la deshace. Restaura también el respaldo previo (ver [Respaldos](#respaldos)). Para volver a seguir `latest`, restaura las dos líneas y reactiva el timer.

### Cuándo NO actualizar

- **Congelamiento del 22 al 24 de diciembre y durante el evento.** Pausa el timer antes: `sudo systemctl disable --now cien-chamacos-actualizar.timer`. Verifica con `systemctl list-timers`. Se reactiva con `enable --now` después del evento.
- Pausa rápida sin tocar systemd: `touch deploy/.no-actualizar` (el script sale sin hacer nada; bórralo para reanudar).
- Con una partida activa el script ya pospone solo, pero el aviso no sustituye al congelamiento: una partida que empiece justo entre la revisión y el `stop` sufre el riesgo de carrera descrito en [Actualizar](#actualizar).
- Fijar `JUEGO_IMAGEN` por digest (`@sha256:`) también detiene el seguimiento automático.

## Respaldos

```bash
curl -X POST -H "X-Ops-Clave: $OPS_CLAVE" http://127.0.0.1:$JUEGO_PUERTO/ops/respaldo
# {"archivo":"/data/respaldos/juego-20261224-203000-123.db"}
```

- Usa `VACUUM INTO`: es seguro con el juego corriendo y con partidas en curso.
- Se guardan los últimos 10 en `data/respaldos/`. Para sacarlos del homelab, copia esos archivos (no `juego.db`).
- Para **restaurar**: `docker compose -f deploy/compose.yaml stop juego`, reemplaza `data/juego.db` por el respaldo, borra `data/juego.db-wal` y `data/juego.db-shm` si existen, y vuelve a levantar. Las partidas activas regresan en pausa recuperada (R-PAU-05).

## Endpoints de operación

| Ruta | Para qué |
|---|---|
| `GET /salud` | `{"estado":"ok"}` si el proceso responde. Sin clave |
| `dotnet CienChamacos.Api.dll --healthcheck` | Subcomando sin servidor: hace `GET /salud` por loopback (puerto de `ASPNETCORE_HTTP_PORTS`/`ASPNETCORE_URLS`, 8080 por defecto) y sale con `0` si responde 200, `1` si no. Lo usa el `HEALTHCHECK` |
| `GET /ops/estado` | `{"partidasActivas":[...]}`. Header `X-Ops-Clave` |
| `POST /ops/respaldo` | `{"archivo": ...}`. Header `X-Ops-Clave` |

Sin la clave (o si `OPS_CLAVE` está vacía) responden `401`.

### Healthcheck del contenedor

La imagen no trae `curl`, por eso el `HEALTHCHECK` del `Dockerfile` y el `healthcheck` de `deploy/compose.yaml` ejecutan la propia app (cada 30 s, 6 s de espera, 3 fallos para marcarlo `unhealthy`, 30 s de arranque). Ver el estado con `docker compose -f deploy/compose.yaml ps` o `docker inspect --format '{{.State.Health.Status}}' <contenedor>`. Docker solo lo marca; para que reinicie un contenedor `unhealthy` hace falta un autoheal aparte, y `restart: unless-stopped` solo cubre procesos que terminan.

### Cambiar un PIN

Edita `PIN_STAFF` o `PIN_PRESENTADOR` en `deploy/.env` y `docker compose -f deploy/compose.yaml up -d juego`. Las sesiones abiertas de ese rol dejan de valer y piden el PIN nuevo (M8). Con un reinicio sin cambiar el PIN, la sesión sigue valiendo.

## Si algo falla durante el evento

| Síntoma | Qué hacer |
|---|---|
| El contenedor se reinició | La partida vuelve sola en **pausa recuperada** en segundos; el staff toca "Reanudar" |
| El staff perdió la conexión más de 10 s | Pausa automática (R-PAU-04); al volver, "Reanudar" |
| `update.sh` dice que hay partidas activas | Termina la partida desde el celular del staff, o espera a que acabe |
| `429` al meter el PIN aunque sea el correcto | Se agotó el límite del rol (30 fallos en 10 minutos entre todas las IP, M2). Espera `Retry-After` (hasta 10 min) |
| Log del contenedor: "No hay PIN de staff" | Falta `PIN_STAFF` en `deploy/.env`; corrígelo y `docker compose -f deploy/compose.yaml up -d juego` |
| Log: "línea N ... se descarta" | Corrige esa línea de `data/preguntas.csv`; se relee al crear la siguiente partida |

## Configuración

Todo se puede poner en `deploy/.env` como variable de entorno (`Juego__Clave=valor`). Las principales:

| Variable | Por defecto | Qué hace |
|---|---|---|
| `PIN_STAFF`, `PIN_PRESENTADOR` | vacío | PIN de cada rol (también `Juego__PinStaff`, `Juego__PinPresentador`). Vacío = nadie entra con ese rol |
| `OPS_CLAVE` | vacío | Clave de `/ops/*` (también `Juego__OpsClave`) |
| `Juego__GraciaStaffSegundos` | 10 | Gracia antes de la pausa automática (R-PAU-04) |
| `Juego__RespaldosAConservar` | 10 | Respaldos que se guardan |
| `Juego__OrigenesPermitidos__0` | — | Orígenes extra para el hub y los POST (por defecto, solo el mismo host) |
| `Juego__ProxiesConocidos__0` | — | IP de Caddy; de ahí se acepta `X-Forwarded-For` |
| `Juego__RedesDeProxy` | `172.16.0.0/12` | Subredes (CIDR, separadas por coma) de las que también se acepta `X-Forwarded-For`: la de las redes puente de Docker, donde vive Caddy si corre en otro contenedor. Vacío = solo `ProxiesConocidos`. Si la LAN del evento usara direcciones `172.16–31.x.x`, cámbialo a la red exacta de Docker (`docker network inspect`), o un invitado podría falsear su IP y saltarse el límite de intentos del PIN |
| `Juego__CookieSegura` | false | Cookie `Secure`; actívala solo con HTTPS |

## Desarrollo local

```bash
dotnet tool restore
dotnet run --project src/Api      # http://localhost:5080, PIN staff 1234, presentador 5678, OPS_CLAVE "desarrollo"
```

En desarrollo la base queda en `src/Api/data/juego.db`, se migra al arrancar y usa `deploy/preguntas-ejemplo.csv`. Migración nueva:

```bash
dotnet ef migrations add <Nombre> --project src/Infrastructure --startup-project src/Infrastructure \
  --output-dir Persistencia/Migraciones --namespace CienChamacos.Infrastructure.Persistencia.Migraciones
dotnet ef migrations has-pending-model-changes --project src/Infrastructure --startup-project src/Infrastructure
```
