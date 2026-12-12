# Ambiente de desarrollo y flujo de ramas

Estado: **propuesta para revisar** (11 dic 2026). Nada de esto está aplicado todavía salvo la rama `develop`. Las partes marcadas como *por verificar* se comprueban al implementarlas.

## 1. Por qué

El homelab ya sirve la **producción alpha** (`main`) por Cloudflare Tunnel. Si cada mejora nueva se desplegara ahí, las pruebas chocarían con quien usa la app real. Se separa en dos ambientes en el mismo homelab:

| | Producción alpha | Desarrollo |
|---|---|---|
| Rama | `main` | `develop` |
| Quién despliega | el runner, tras CI verde en `main` | el runner, tras CI verde en `develop` |
| Imagen | `ghcr.io/gdegilberto/cien-chamacos-dijeron:latest` y `:sha-xxxxxxx` | mismo paquete con la etiqueta `:develop` y `:dev-sha-xxxxxxx` |
| Clon en el homelab | `/opt/cien-chamacos` | `/opt/cien-chamacos-dev` (nuevo) |
| Proyecto de Docker | `cien-chamacos` | `cien-chamacos-dev` |
| Puerto | `JUEGO_PUERTO` actual | otro, por ejemplo `8081` |
| Datos (`JUEGO_DATOS`) | `/opt/cien-chamacos-datos` | `/opt/cien-chamacos-dev-datos` (propios: partidas, preguntas, respaldos, música) |
| Dirección | https://cienmexicanos.oraora.dev/ | otro nombre en el mismo túnel (opcional), por ejemplo `dev.<dominio>` |

Los datos son aparte: probar en desarrollo nunca toca partidas ni preguntas de producción.

## 2. Flujo de ramas

- `main` = producción alpha. `develop` = integración y pruebas.
- Todo cambio nuevo sale de `develop` en una rama `feat/…`, `fix/…`, `docs/…` o `chore/…` y vuelve a `develop` por PR, con **squash**.
- **Liberar**: PR de `develop` a `main`, con **merge commit** (no squash; con squash las dos ramas divergen y cada liberación genera conflictos). Se hace cuando una versión de `develop` se probó y la persona dueña la da por estable.
- **Hotfix**: rama desde `main`, PR a `main` (con squash) y luego se lleva el mismo arreglo a `develop` (merge de `main` a `develop`). Solo para arreglos urgentes en producción.
- Cada PR espera todos los checks en verde. Un PR se mergea solo cuando la persona dueña lo pide.

## 3. Cambios de CI y despliegue (por hacer)

1. `ci.yml`: ya corre en todo PR; se agrega `develop` a los push (PR #51).
2. `publicar.yml`: hoy publica y despliega solo si la rama es `main`. Se amplía a `develop` con **condiciones por rama**, no con una condición general:
   - `main`: igual que hoy (`:latest`, `:sha-…`, clon `/opt/cien-chamacos`, entorno `produccion`).
   - `develop`: etiqueta `:develop` y `:dev-sha-…`, clon `/opt/cien-chamacos-dev`, entorno `desarrollo`, grupo de concurrencia propio para que un despliegue de desarrollo no bloquee ni se mezcle con uno de producción.
3. Seguridad (A13 en [08-seguridad.md](08-seguridad.md)): hoy solo `main` puede disparar un despliegue. Al agregar `develop`, quien pueda mergear a `develop` despliega en el homelab (aunque en un ambiente separado). Por eso conviene **proteger `develop` igual que `main`**: PR obligatorio y checks verdes. El job `Sin runner propio fuera de publicar` sigue vigente.
4. `.no-actualizar`: cada clon tiene el suyo. Congelar producción el 22 dic no congela desarrollo, y al revés.

## 4. Montaje en el homelab (lo ejecuta la persona dueña)

**Camino corto:** el script `deploy/crear-ambiente-dev.sh` hace los pasos 1, 2, 5 y 6 de abajo en un solo comando, genera PIN y clave al azar y los muestra solo en la pantalla de quien lo corre (el repo y los registros de GitHub son públicos, nada de eso se sube):

```bash
sudo git clone --branch develop https://github.com/GDeGilberto/cien-chamacos-dijeron.git /opt/cien-chamacos-dev
sudo bash /opt/cien-chamacos-dev/deploy/crear-ambiente-dev.sh            # añade --https si lo abrirás por el túnel
```

El script se niega a correr en el clon de producción, fuera de la rama `develop`, si ya existe un `deploy/.env` o si el puerto está ocupado, y no arranca nada si Docker no ve este ambiente como el proyecto `cien-chamacos-dev`. El detalle manual, por si hace falta:

1. Clonar el repo en `/opt/cien-chamacos-dev` y dejarlo en `develop`.
2. Crear `deploy/.env` propio con, como mínimo:
   - `JUEGO_PUERTO=8081` (cualquiera libre);
   - `JUEGO_DATOS=/opt/cien-chamacos-dev-datos`;
   - `JUEGO_IMAGEN` y `MIGRATE_IMAGEN` con la etiqueta `:develop`;
   - `COMPOSE_PROJECT_NAME=cien-chamacos-dev` (el `name:` del compose es `cien-chamacos`; si los dos ambientes comparten nombre de proyecto, Docker los trata como el mismo y se pisan. *Por verificar* que esta variable tenga prioridad sobre `name:` en la versión de Compose del homelab; si no, se pasa `-p cien-chamacos-dev` en los scripts).
   - Una `OPS_CLAVE` distinta a la de producción y `Juego__CookieSegura=true` si se publica por HTTPS.
3. Si se quiere una dirección de internet: en el túnel existente, agregar un *Public hostname* nuevo (`dev.<dominio>`) hacia `http://<ip-del-homelab>:8081`. Se puede poner delante **Cloudflare Access** para que solo entren personas autorizadas (el ambiente de pruebas no necesita ser público).
4. Registrar el mismo runner (o uno nuevo) para que acepte el job de desarrollo. *Por verificar*: el runner actual lleva las etiquetas `self-hosted, linux, homelab`; con una sola máquina basta con las mismas, ya que la separación la hace el clon y el proyecto de Docker.
5. Primer arranque: `docker compose -f compose.yaml run --rm migrate` y `docker compose -f compose.yaml up -d`, como en [11-operacion.md](11-operacion.md).

## 5. Qué se queda igual

- El código, el Dockerfile y el compose no cambian: un ambiente es solo otro `.env`, otro clon y otras etiquetas.
- El despliegue sigue negándose si hay una partida activa en **ese** ambiente.

## 6. Decisiones abiertas

- ¿Desarrollo accesible desde internet (con Access) o solo en la red local?
- ¿Mismo runner con las mismas etiquetas, o uno aparte?
- ¿Se activa la protección de ramas en `main` y `develop` (recomendado)?
- Las funciones de acceso, administración y moderación para internet (login, modo privado o público, panel de administrador) se diseñan aparte y se construyen primero en `develop`.
