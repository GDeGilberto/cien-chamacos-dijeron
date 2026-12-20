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
| `/data/preguntas.csv` | Las preguntas de la noche. Se editan desde `/staff/preguntas` (ver abajo) |
| `/data/respaldos/` | Respaldos `VACUUM INTO` (`juego-*.db`, los **últimos 10**) y copias de `preguntas.csv` (`preguntas-*.csv`, las **últimas 20**) |
| `/data/musica/` | Canciones descargadas a pedido del staff (`<id>.mp3`, `.ogg` u `.opus`; D-49). Ver abajo |
| `/data/llaves/` | Llaves de Data Protection que firman la cookie de sesión. Así el staff no tiene que volver a meter su PIN tras un reinicio |

- `/data/musica/` **no hace falta respaldarla**: es una caché de archivos públicos que se vuelven a bajar desde el staff (`POST /api/musica/{id}/descargar`). Se puede borrar entera con el juego parado o archivo por archivo desde la app (`DELETE /api/musica/{id}`). La canción por defecto no vive ahí: viene dentro de la imagen. Descargar una canción **necesita salida a internet del servidor** (solo a `incompetech.com` y `opengameart.org`, por https); en el evento real, con Cloudflare Tunnel, el servidor la tiene. En una LAN sin internet, descarga las canciones antes del evento: lo ya descargado funciona sin red. Si una descarga se interrumpe, quedan archivos `*.part` que se borran solos al arrancar. Configurable con `Juego__CarpetaMusica` (por defecto `/data/musica`, dentro del volumen ya montado; el contenedor es de solo lectura salvo `/data`).
- Va en **disco local** del homelab. Nunca NFS ni una carpeta de Syncthing (SQLite en WAL se corrompe en red).
- La imagen corre como UID 1654: la carpeta debe ser suya.
- **Nunca copies `juego.db` con el juego corriendo.** Para respaldar usa `/ops/respaldo`.

## Formato del CSV de preguntas

```
id,categoria,pregunta,respuesta1,puntos1,respuesta2,puntos2,...,respuesta8,puntos8
P01,Posada,Nombra algo que se come en una posada mexicana,Tamales,30,Buñuelos,16,Pavo,12,...
```

- UTF-8, separado por comas; los campos con comas o comillas van entre comillas dobles (`"Tamales, verdes"`).
- De 3 a 8 respuestas por pregunta (R-PRG-01). Las columnas sobrantes van vacías.
- Puntos enteros positivos y **sin repetir** dentro de una pregunta (D-08).
- El orden en el archivo no importa: el servidor ordena por puntos y numera 1..N.
- Una pregunta inválida se descarta y queda en el log del contenedor con su número de línea; las demás se usan.
- El CSV se lee al crear cada partida: se puede corregir sin reiniciar. Las partidas en curso conservan su copia (D-34).
- **El orden del archivo importa** (D-42, D-43): con *Preguntas en orden aleatorio* apagado en Nueva partida, las preguntas salen en el orden del archivo (rondas, 2 de reemplazo, 2 de desempate y lo que sobra para elegir a mano). Con el interruptor activado (lo normal) cada partida baraja su propia copia al crearse.
- Longitudes máximas: id 20, categoría 40, pregunta 200 y respuesta 80 caracteres; hasta 500 preguntas. Para empezar una partida hacen falta al menos 8 preguntas válidas (D-14).

## Editar las preguntas desde el celular o la PC

Ya **no hace falta copiar el CSV a mano al homelab** (D-40). Entra como staff y abre **`/staff/preguntas`** (en **Nueva partida** hay un enlace "Preguntas"; también puedes escribir la dirección). Lo que ves ahí es lo que el servidor tiene en `/data/preguntas.csv`.

- **Agregar, editar, eliminar**: cada pregunta lleva categoría, la pregunta y de 3 a 8 respuestas con puntos enteros distintos. Eliminar pide mantener pulsado.
- **Importar CSV**: elige el archivo, revisa la vista previa (cuántas son válidas, cuántas inválidas y el motivo de cada línea) y confirma. *Combinar por id* reemplaza las que ya existen y agrega las nuevas; *Reemplazar todo* deja solo las del archivo.
- **Exportar CSV**: baja `preguntas.csv`. Las celdas que empiezan con `=`, `+`, `-` o `@` salen con una comilla simple delante para que Excel no las tome por fórmulas (si vuelves a importar ese archivo, quítala). El archivo baja con BOM UTF-8 para que Excel muestre bien los acentos.
- **Ordenar**: cada fila tiene un asa (⋮⋮) para **arrastrarla**, su número de posición y botones ▲ ▼ (sirven con el dedo, el teclado y lectores de pantalla; en el asa también las flechas arriba y abajo). Hay que quitar los filtros para ordenar. El orden se guarda al instante en `preguntas.csv`; si el servidor lo rechaza, la lista vuelve a como estaba. Si el banco cambió desde otra pantalla (`409`), se recarga y hay que ordenar otra vez.
- **REVOLVER**: baraja todo el banco al azar y lo guarda (pide confirmación; deja copia de respaldo). Avisa "Preguntas revueltas".
- **Orden aleatorio por partida** (D-43): Nueva partida trae el interruptor "Preguntas en orden aleatorio" activado. Con él, la partida baraja **su copia** al crearse y prefiere las preguntas que menos han salido en partidas anteriores de este servidor (no se repiten hasta que ya salieron todas; entonces se vuelve a barajar todo). Con el interruptor apagado salen en el orden de la lista y no se salta ninguna. La partida guarda su copia ya barajada: un reinicio del servidor no cambia su orden.
- Si quedan **menos de 8 preguntas válidas** la pantalla lo avisa (se puede guardar igual, pero no se podrá empezar una partida).
- **Los cambios aplican desde la siguiente partida**; las partidas en curso no se alteran.
- **Respaldos**: antes de cada cambio se copia el archivo a `/data/respaldos/preguntas-AAAAMMDD-HHmmss-fff-NN.csv` (se conservan las últimas 20; `Juego__RespaldosDePreguntasAConservar`). Para deshacer un cambio, copia ese respaldo sobre `/data/preguntas.csv` (se relee al crear la siguiente partida).
- Al guardar desde la pantalla, el archivo se reescribe completo (mismo encabezado, UTF-8 sin BOM): las líneas inválidas que tuviera se pierden del archivo, pero quedan en el respaldo. La pantalla las cuenta ("El archivo tiene N líneas inválidas").
- Salir de `/staff` en plena partida desconecta al staff y activa la pausa automática (R-PAU-04). Edita las preguntas entre partidas, o desde otro celular.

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

El CSV de la primera instalación es solo el punto de partida: después las preguntas se ven y se editan desde /staff/preguntas, sin copiar archivos (ver *Editar las preguntas desde el celular o la PC*).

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

Despliegue por **runner self-hosted** instalado en el homelab: GitHub publica la imagen y un runner que corre dentro del homelab (conexión saliente, nunca entrante) actualiza el clon y despliega. GitHub no entra al homelab: sin SSH, sin secretos en el repo, sin puertos abiertos a internet. Como el repo es público, el runner está endurecido (ver [Endurecer el runner](#endurecer-el-runner)). Amenazas en [Seguridad, A13](08-seguridad.md).

```
PR -> CI (y "Docker (PR)" si toca Dockerfile/deploy/src) -> squash a main -> CI en main
   -> "Publicar imagen" (job publicar) -> GHCR (:sha-<corto> y :latest)
   -> job desplegar (runner del homelab) -> git al SHA exacto -> actualizar-auto.sh -> update.sh -> /salud
```

1. **PR.** Corre el CI. Si el PR toca `Dockerfile`, `deploy/`, `src/` o dependencias, el workflow `Docker (PR)` construye las dos imágenes sin publicar; así una rotura del Dockerfile se ve antes de fusionar (no es un check requerido). Ningún job de un PR usa el runner del homelab.
2. **Publicar.** Al terminar el CI en `main` con éxito, el job `publicar` de `.github/workflows/publicar.yml` construye el mismo commit y publica `ghcr.io/gdegilberto/cien-chamacos-dijeron` y `...-migrate` con los tags `sha-<7 caracteres>` y `latest` (linux/amd64), usando solo `GITHUB_TOKEN`. También se puede lanzar a mano (`workflow_dispatch`, solo desde `main`).
3. **Desplegar.** El job `desplegar` (`needs: publicar`, `runs-on: [self-hosted, linux, homelab]`, `environment: produccion`, mismas condiciones que `publicar`) hace, en el homelab:
   - si existe `deploy/.no-actualizar`, se omite con un aviso (así funciona el congelamiento);
   - `git fetch` y `git checkout --detach` del **SHA exacto** que pasó el CI en `/opt/cien-chamacos` (nunca corre scripts de otra ref);
   - `deploy/verificar-ambiente.sh` (lo llaman `actualizar-auto.sh` y `update.sh` antes de detener nada): aborta si `deploy/.env` tiene líneas que no son `CLAVE=valor`, comentario o vacías, o si el proyecto de Compose no es el esperado (`PROYECTO_ESPERADO`: `cien-chamacos-dev` en desarrollo, `cien-chamacos` en producción; lo define el workflow). Evita que un `.env` dañado, por ejemplo con `COMPOSE_PROJECT_NAME` mal escrito, haga que el despliegue de un ambiente detenga el contenedor del otro;
   - `deploy/actualizar-auto.sh` con `DESPLIEGUE_ESTRICTO=1`: baja `latest`, compara con el contenedor y, si hay una nueva y no hay partidas activas, corre `update.sh` (respaldo, migrate, arranque, `/salud`);
   - antes de bajar la imagen y al terminar, `docker image prune --force` borra las imágenes sin uso de versiones anteriores (la que corre no se toca; para volver atrás se baja el tag `sha-xxxxxxx` de GHCR), así el disco del homelab no se llena;
   - **con partida activa el job falla** (salida 3) con el mensaje "hay partida activa, vuelve a ejecutar el job cuando termine"; al terminar la partida, usa *Re-run jobs* en la pestaña *Actions*;
   - verifica `/salud` y deja en el *summary* del job el commit, la imagen y su revisión. Se usa `:latest`, pero queda registrado el SHA (si la revisión de la imagen difiere, avisa).
   Un solo despliegue a la vez (`concurrency: desplegar`, sin cancelar).

**Alternativa sin runner: timer de systemd.** `deploy/actualizar-auto.sh` también corre solo cada 5 min con el timer de `deploy/systemd/` (o cron), sin modo estricto: con partida activa pospone y reintenta. **No actives el timer y el runner a la vez**: se pisarían (el `flock` evita solapes, pero dos mecanismos hacen difícil saber qué desplegó qué). Elige uno. Instalación del timer:

```bash
sudo cp deploy/systemd/cien-chamacos-actualizar.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now cien-chamacos-actualizar.timer
systemctl list-timers cien-chamacos-actualizar.timer
journalctl -u cien-chamacos-actualizar.service -f      # log
```

(ajusta `User=` y las rutas de los dos archivos). Prueba manual: `deploy/actualizar-auto.sh`. Con cron: `*/5 * * * * /ruta/deploy/actualizar-auto.sh >> /var/log/cien-chamacos-actualizar.log 2>&1`.

> **Pendiente (no implementado): entorno de pruebas (staging).** Hoy todo `main` con CI verde llega a producción. Una idea es un segundo despliegue (otro puerto o equipo, base de datos aparte) que reciba primero la imagen y se promueva a producción con aprobación en el `environment`. Queda como mejora futura.

### Primera vez (pasos manuales del dueño)

1. **Hacer público el paquete en GHCR.** Los paquetes nacen privados. Tras la primera publicación: GitHub, perfil, *Packages*, `cien-chamacos-dijeron` y `cien-chamacos-dijeron-migrate`, *Package settings*, *Danger Zone*, *Change visibility*, *Public*. Así el homelab hace `pull` sin credenciales ni tokens guardados. Verifica sin sesión: `docker pull ghcr.io/gdegilberto/cien-chamacos-dijeron:latest`. (Si el paquete queda sin vincular al repo, en *Package settings* conéctalo a este repo.)
2. **Poner las imágenes en `deploy/.env`** (ver `deploy/.env.example`):
   ```
   JUEGO_IMAGEN=ghcr.io/gdegilberto/cien-chamacos-dijeron:latest
   MIGRATE_IMAGEN=ghcr.io/gdegilberto/cien-chamacos-dijeron-migrate:latest
   ```
   Sin esas variables el compose sigue construyendo localmente con el Dockerfile.
3. **Clonar el repo** en `/opt/cien-chamacos` con el usuario del runner (`gdegilberto`) y dejar ahí `deploy/.env`.
4. **Crear el environment `produccion`** en GitHub (*Settings, Environments*), **sin secretos**.
5. **Instalar el runner** (siguiente sección) y aplicar el endurecimiento.

### Instalar el runner (ZimaOS)

Todo como el usuario sin privilegios `gdegilberto` (no root), que debe estar en el grupo `docker` (`groups` debe listar `docker`; si no: `sudo usermod -aG docker gdegilberto` y volver a entrar).

1. En GitHub, repo `GDeGilberto/cien-chamacos-dijeron`, *Settings, Actions, Runners, New self-hosted runner* (Linux, x64). Copia el **token de registro** (caduca en 1 hora; no lo guardes ni lo pegues en el repo). Las instrucciones de esa página traen la versión y el enlace vigentes.
2. Descarga y descomprime el runner oficial:
   ```bash
   mkdir -p ~/actions-runner && cd ~/actions-runner
   curl -fsSL -o runner.tar.gz -L https://github.com/actions/runner/releases/download/v<VERSION>/actions-runner-linux-x64-<VERSION>.tar.gz
   # compara el SHA-256 con el que publica la página de la release
   echo "<SHA256>  runner.tar.gz" | sha256sum -c
   tar xzf runner.tar.gz && rm runner.tar.gz
   ```
3. Regístralo **solo en este repo** (nunca a nivel organización) con la etiqueta `homelab`:
   ```bash
   ./config.sh --url https://github.com/GDeGilberto/cien-chamacos-dijeron --token <TOKEN> --labels homelab --unattended
   ```
4. Instálalo como servicio. Con systemd:
   ```bash
   sudo ./svc.sh install gdegilberto
   sudo ./svc.sh start
   sudo ./svc.sh status
   ```
   **Si ZimaOS no tiene systemd utilizable** (`systemctl` falla o el servicio no sobrevive a reinicios), alternativas:
   - `@reboot` en el crontab de `gdegilberto`: `@reboot cd ~/actions-runner && nohup ./run.sh >> ~/actions-runner/runner.log 2>&1 &` (y arráncalo la primera vez con ese mismo comando);
   - o un contenedor del runner con el socket de Docker montado. Evítalo si puedes: montar `docker.sock` equivale a dar root sobre el host, y el modo de arriba es más simple.
5. **Verifica:** en GitHub, *Settings, Actions, Runners*: debe aparecer `homelab` en estado **Idle** (verde). *Offline* = el servicio no corre (`sudo ./svc.sh status`, o `tail ~/actions-runner/runner.log`); *Active* = está ejecutando un job.
6. **Desinstalar:** `sudo ./svc.sh stop && sudo ./svc.sh uninstall`, luego `./config.sh remove --token <TOKEN-DE-REMOCION>` (token nuevo en la misma página de GitHub) y borra `~/actions-runner`. Si el equipo ya no existe, quita el runner a mano en *Settings, Actions, Runners*.

### Particularidades de ZimaOS (probado en el homelab)

Cosas que salieron en la primera instalación real y que no son obvias:

- **`HOME` es `/DATA`.** El usuario `gdegilberto` tiene su casa en `/DATA`, así que `~/actions-runner` es `/DATA/actions-runner`. Todo se crea como ese usuario; si una carpeta queda de `root` (por haberla creado con `sudo`), `curl` falla con `(23) client returned ERROR on write` y se arregla con `sudo chown -R gdegilberto:samba <carpeta>`.
- **`/DATA/.docker` no es la configuración del cliente de Docker.** Es el almacén interno del daemon (imágenes, capas, volúmenes), de `root` y con permisos cerrados. Como el cliente busca su configuración en `$HOME/.docker`, el usuario sin privilegios ve `Error loading config file: ... permission denied` y `docker compose -f ...` falla con `unknown shorthand flag: 'f'`. La solución es darle al cliente una carpeta propia: `mkdir -p /DATA/actions-runner/dockercfg` y, para el runner, `echo 'DOCKER_CONFIG=/DATA/actions-runner/dockercfg' >> /DATA/actions-runner/.env`, luego `cd /DATA/actions-runner && sudo ./svc.sh stop && sudo ./svc.sh start`. No abras los permisos de `/DATA/.docker`.
- **El plugin de Compose** está en `/usr/lib/docker/cli-plugins` (Compose 2.32.4 al escribir esto); no hace falta instalarlo.
- **`svc.sh` solo se encuentra desde la carpeta del runner** (`cd /DATA/actions-runner`).
- **El puerto lo define `JUEGO_PUERTO` en `deploy/.env`** (en este homelab es 100, no 80); el despliegue y el healthcheck lo leen de ahí.
- **Al pegar comandos largos en la terminal**, si el cliente los parte en dos líneas fallan (por ejemplo `curl` sin URL). Usa una variable (`URL=...`) para acortarlos.

### Endurecer el runner

Un runner propio en un repo público es el punto más delicado del despliegue: ejecuta código de los workflows en tu red. Checklist:

1. **Usuario sin privilegios.** El runner corre como `gdegilberto`, nunca como root ni con `sudo` sin contraseña para el servicio. Solo necesita el grupo `docker`; ten presente que ese grupo es casi root, por eso los demás puntos importan.
2. **Solo `publicar.yml` usa `self-hosted`.** Ningún job de `ci.yml`, `docker-pr.yml` ni de otro workflow puede usarlo. El job `Sin runner propio fuera de publicar` de `ci.yml` falla el CI si otro workflow contiene `self-hosted` o `homelab`. Mantén ese job como check requerido en la protección de `main`.
3. **Aprobación de PR de forks** (lo aplica el dueño en GitHub): *Settings, Actions, General, Fork pull request workflows from outside collaborators*: **Require approval for all outside collaborators**. Así ningún workflow de un fork corre sin que lo apruebes. Aun así, los PR no usan el runner.
4. **`environment: produccion` sin secretos.** Nada que robar desde el job. Si luego se quiere, se pueden agregar revisores obligatorios (útil para el staging futuro).
5. **Runner solo en este repo**, no a nivel organización ni cuenta, para que ningún otro repo pueda dirigir jobs al homelab.
6. **Condiciones del job `desplegar`:** solo `workflow_run` de un push a `main` del mismo repo o `workflow_dispatch` desde `main`; nunca `pull_request` ni forks; `permissions: contents: read`; sin `pull_request_target`.
7. **Código exacto.** El job lleva el clon al SHA que pasó el CI y no ejecuta scripts de otra ref.
8. **Actualizar el runner periódicamente** (cada mes o cuando GitHub publique una versión nueva; si el runner queda muy viejo GitHub deja de asignarle jobs): `sudo ./svc.sh stop`, descomprime la versión nueva sobre `~/actions-runner` y `sudo ./svc.sh start`. Actualiza también ZimaOS y Docker.
9. **Control de red:** si el router lo permite, que el homelab no pueda iniciar conexiones hacia el resto de tu LAN salvo lo necesario.
10. **Congelamiento:** `touch /opt/cien-chamacos/deploy/.no-actualizar` pausa también el job (se omite con aviso). Desactivar el runner (`sudo ./svc.sh stop`) también lo detiene.

### Rollback por tag

Cada commit de `main` deja su imagen `sha-<7 caracteres>` (el SHA corto del commit, visible en la pestaña *Actions* o en `git log`). Para volver a una versión anterior:

```bash
touch deploy/.no-actualizar                                    # que ni el runner ni el timer la pisen con :latest
# en deploy/.env, fija ambas imágenes al mismo tag:
#   JUEGO_IMAGEN=ghcr.io/gdegilberto/cien-chamacos-dijeron:sha-abc1234
#   MIGRATE_IMAGEN=ghcr.io/gdegilberto/cien-chamacos-dijeron-migrate:sha-abc1234
deploy/update.sh                                              # respalda, migra y arranca esa versión (borra .no-actualizar al volver a latest)
```

Las migraciones solo avanzan: si la versión mala trajo una migración, volver a una imagen anterior no la deshace. Restaura también el respaldo previo (ver [Respaldos](#respaldos)). Para volver a seguir `latest`, restaura las dos líneas, borra `deploy/.no-actualizar` (y reactiva el timer si ese es tu mecanismo).

### Cuándo NO actualizar

- **Congelamiento del 22 al 24 de diciembre y durante el evento.** Pausa antes con `touch deploy/.no-actualizar` (en `/opt/cien-chamacos/deploy/`): el job `desplegar` se omite con aviso. Si usas el timer en vez del runner, también `sudo systemctl disable --now cien-chamacos-actualizar.timer` (verifica con `systemctl list-timers`). Se reanuda borrando el archivo (y `enable --now` del timer).
- Pausa rápida sin tocar systemd: `touch deploy/.no-actualizar` (el script y el job `desplegar` no hacen nada; bórralo para reanudar).
- Con una partida activa el timer pospone solo y el job `desplegar` falla a propósito (se reejecuta después), pero el aviso no sustituye al congelamiento: una partida que empiece justo entre la revisión y el `stop` sufre el riesgo de carrera descrito en [Actualizar](#actualizar).
- Fijar `JUEGO_IMAGEN` por digest (`@sha256:`) también detiene el seguimiento automático.

## Respaldos

```bash
curl -X POST -H "X-Ops-Clave: $OPS_CLAVE" http://127.0.0.1:$JUEGO_PUERTO/ops/respaldo
# {"archivo":"/data/respaldos/juego-20261224-203000-123.db"}
```

- Usa `VACUUM INTO`: es seguro con el juego corriendo y con partidas en curso.
- El servidor hace uno solo cada 24 horas (`Juego__RespaldoCadaHoras`); si al arrancar el último es más viejo, lo hace en ese momento.
- Se guardan los últimos 10 en `data/respaldos/`, o en la carpeta de `JUEGO_RESPALDOS` si la defines en `deploy/.env` (por ejemplo otro disco: `/DATA/backups/cien-chamacos-dijeron`, con dueño `1654:1654`). Para sacarlos del homelab, copia esos archivos (no `juego.db`).
- Para **restaurar**: `docker compose -f deploy/compose.yaml stop juego`, reemplaza `data/juego.db` por el respaldo, borra `data/juego.db-wal` y `data/juego.db-shm` si existen, y vuelve a levantar. Las partidas activas regresan en pausa recuperada (R-PAU-05).

## Endpoints de operación

| Ruta | Para qué |
|---|---|
| `GET /salud` | `{"estado":"ok"}` si el proceso responde. Sin clave |
| `dotnet CienChamacos.Api.dll --healthcheck` | Subcomando sin servidor: hace `GET /salud` por loopback (puerto de `ASPNETCORE_HTTP_PORTS`/`ASPNETCORE_URLS`, 8080 por defecto) y sale con `0` si responde 200, `1` si no. Lo usa el `HEALTHCHECK` |
| `GET /ops/estado` | `{"partidasActivas":[...]}`. Header `X-Ops-Clave` |
| `POST /ops/respaldo` | `{"archivo": ...}`. Header `X-Ops-Clave` |
| `GET /ops/metricas` | Estado del servidor (ver abajo). Header `X-Ops-Clave` |

Sin la clave (o si `OPS_CLAVE` está vacía) responden `401`.

### Métricas y avisos

`GET /ops/metricas` devuelve: `partidasActivas`, `conexiones`, `conexionesRechazadas` y `llamadasRechazadas` (desde el arranque), `memoriaMb`, `baseMb`, `discoLibreMb` (del volumen de datos), `ultimoRespaldo` y `segundosArriba`.

El log avisa (`warn`) si queda menos de 1 GB libre en el volumen o si falla un respaldo automático. Todavía no se manda ningún aviso fuera del homelab.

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
| Log: "línea N ... se descarta" | Corrígela desde `/staff/preguntas` (o en `data/preguntas.csv`); se relee al crear la siguiente partida |

## Configuración

Todo se puede poner en `deploy/.env` como variable de entorno (`Juego__Clave=valor`). Las principales:

| Variable | Por defecto | Qué hace |
|---|---|---|
| `PIN_STAFF`, `PIN_PRESENTADOR` | vacío | PIN de cada rol (también `Juego__PinStaff`, `Juego__PinPresentador`). Vacío = nadie entra con ese rol |
| `OPS_CLAVE` | vacío | Clave de `/ops/*` (también `Juego__OpsClave`) |
| `Juego__CarpetaMusica` | `/data/musica` | Dónde se guardan las canciones descargadas (D-49) |
| `Juego__GraciaStaffSegundos` | 10 | Gracia antes de la pausa automática (R-PAU-04) |
| `Juego__RespaldosAConservar` | 10 | Respaldos de la base que se guardan |
| `Juego__RespaldoCadaHoras` | 24 | Respaldo automático de la base. `0` = solo a pedido |
| `Juego__RespaldosDePreguntasAConservar` | 20 | Copias de `preguntas.csv` que se guardan antes de cada edición (D-40) |
| `Juego__OrigenesPermitidos__0` | — | Orígenes extra para el hub y los POST (por defecto, solo el mismo host) |
| `Juego__ProxiesConocidos__0` | — | IP de Caddy; de ahí se acepta `X-Forwarded-For` |
| `Juego__RedesDeProxy` | `172.16.0.0/12` | Subredes (CIDR, separadas por coma) de las que también se acepta `X-Forwarded-For`: la de las redes puente de Docker, donde vive Caddy si corre en otro contenedor. Vacío = solo `ProxiesConocidos`. Si la LAN del evento usara direcciones `172.16–31.x.x`, cámbialo a la red exacta de Docker (`docker network inspect`), o un invitado podría falsear su IP y saltarse el límite de intentos del PIN |
| `Juego__CookieSegura` | false | Cookie `Secure`; actívala solo con HTTPS |
| `Juego__TableroSinVinculo` | true | `true`: `/tablero` abre sin vincular y muestra el juego de la casa (la posada). `false` (desarrollo y público): sin sesión no ve nada y la tele se vincula en `/pantalla` con un árbitro |
| `Juego__BrevoApiKey` | vacía | Llave de la API de Brevo para mandar los códigos de las cuentas con correo. Sin ella (o sin `Juego__CorreoRemitente`, un remitente verificado en Brevo) no se ofrecen cuentas con correo |
| `Juego__CorreoRemitente` | vacío | Correo remitente verificado en Brevo; `Juego__CorreoRemitenteNombre` es el nombre que se ve |
| `Juego__MaxPartidasActivas` | 20 | Partidas sin terminar a la vez; al llegar, crear otra responde `429`. `0` = sin tope |
| `Juego__CaducidadPartidaHoras` | 12 | Horas sin comandos para darla por abandonada (R-FIN-04). `0` = no caducan |
| `Juego__RetencionPartidasDias` | 30 | Días sin actividad para borrar una partida de sala ya terminada, con su historial (R-DAT-01). `0` = no se borran |
| `Juego__RetencionCuentasDias` / `Juego__AvisoDeBorradoCuentasDias` | 365 / 30 | Días sin entrar para borrar una cuenta sin rol de administración, y días de aviso por correo antes de borrarla (R-DAT-02). `0` en el primero = no se borran |
| `Juego__RetencionSinConfirmarHoras` | 48 | Horas que se guarda una cuenta que nunca confirmó su correo antes de borrarla (registros falsos o abandonados). Volver a registrarse reinicia el plazo. `0` = no se borran |
| `Juego__CorreosMaxPorHora` | 100 | Tope de correos de cuenta (registro, reenvío y «olvidé mi contraseña») por hora entre todos los visitantes, para no gastar la cuota del proveedor (Brevo gratis: ~300 al día) si alguien prueba direcciones distintas sin parar. Pasado el tope responde 429 con `Retry-After`. `0` = sin tope |
| `Juego__MaxConexiones` / `Juego__MaxConexionesPorIp` | 500 / 40 | Conexiones al hub a la vez, en total y por IP. `0` = sin tope |
| `Juego__LlamadasPorConexion` | 60 | Llamadas al hub por conexión cada 10 segundos. `0` = sin límite |
| `Juego__TamanoMaximoDeMensaje` | 8192 | Bytes del mensaje más grande que el hub acepta de un cliente |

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
