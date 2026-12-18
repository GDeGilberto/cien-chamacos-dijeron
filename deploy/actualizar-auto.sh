#!/usr/bin/env bash
# Despliegue continuo, lado homelab (modelo PULL; docs/11-operacion.md, "Despliegue continuo").
# Pensado para correr cada 5 min por un systemd timer (deploy/systemd/) o cron:
#   1. si existe deploy/.no-actualizar, no hace nada (pausa manual);
#   2. baja la imagen del tag de JUEGO_IMAGEN (normalmente ...:latest) y compara su ID con la
#      del contenedor que corre; si es la misma, termina sin tocar nada;
#   3. si hay una nueva y NO hay partidas activas, delega en update.sh (respaldo, migrate, arranque);
#   4. si hay una partida activa, no hace nada y se reintenta en el siguiente ciclo.
# Un flock evita que dos ejecuciones se solapen. Códigos de salida: 0 = nada que hacer, actualizado
# o pospuesto por partida activa; 1 = error real (systemd lo marca como fallido).
# Modo estricto (DESPLIEGUE_ESTRICTO=1, lo usa el job "desplegar" del runner): con partida activa
# sale con 3 en vez de 0, para que el job falle de forma visible y se reejecute al terminar.
# Sin la variable (timer/cron) el comportamiento no cambia.
set -euo pipefail

cd "$(dirname "$0")"

log() { printf '%s actualizar-auto: %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*"; }

exec 9>"${TMPDIR:-/tmp}/cien-chamacos-actualizar.lock"
if ! flock -n 9; then
  log "otra ejecución sigue en curso; salgo"
  exit 0
fi

if [[ -e .no-actualizar ]]; then
  log "pausado (existe deploy/.no-actualizar); no hago nada"
  exit 0
fi

if [[ ! -f .env ]]; then
  log "falta deploy/.env" >&2
  exit 1
fi

# Antes de tocar nada: .env válido y proyecto de Compose correcto (PROYECTO_ESPERADO la define el workflow).
./verificar-ambiente.sh || { log "el ambiente no pasó la verificación; no hago nada" >&2; exit 1; }

# Las imágenes de versiones anteriores quedan sin etiqueta cuando :latest se mueve y llenan el disco del homelab.
# Solo borra las que ningún contenedor usa (la que corre no se toca); volver atrás baja el tag sha-xxxxxxx de GHCR.
limpiar() {
  docker image prune --force >/dev/null 2>&1 && log "imágenes sin uso eliminadas" || log "no pude limpiar imágenes viejas (sigo)" >&2
}

valor() { grep -E "^$1=" .env | tail -n 1 | cut -d= -f2- | tr -d '\r' || true; }

imagen="$(valor JUEGO_IMAGEN)"
migrate="$(valor MIGRATE_IMAGEN)"
clave="$(valor OPS_CLAVE)"
puerto="$(valor JUEGO_PUERTO)"
url="http://127.0.0.1:${puerto:-80}"
compose=(docker compose -f compose.yaml)

if [[ -z "$imagen" || -z "$migrate" ]]; then
  log "JUEGO_IMAGEN y MIGRATE_IMAGEN no están en deploy/.env; el modo automático solo usa imágenes de GHCR" >&2
  exit 1
fi
if [[ "$imagen" == *@sha256:* ]]; then
  log "JUEGO_IMAGEN está fijada por digest: no hay nada que seguir; salgo"
  exit 0
fi

contenedor="$("${compose[@]}" ps -q juego 2>/dev/null || true)"
if [[ -z "$contenedor" ]]; then
  log "el juego no está corriendo; no actualizo solo (usa deploy/update.sh --primera-vez o 'docker compose up -d')" >&2
  exit 1
fi

# Antes de bajar nada, libera lo que dejaron versiones anteriores (con el disco lleno el pull falla).
limpiar

# Bajar la imagen no toca el contenedor que corre.
if ! "${compose[@]}" pull --quiet juego migrate; then
  log "no pude bajar las imágenes (¿sin internet o paquete privado?); reintento luego" >&2
  exit 1
fi

actual="$(docker inspect --format '{{.Image}}' "$contenedor")"
nueva="$(docker image inspect --format '{{.Id}}' "$imagen")"
if [[ "$actual" == "$nueva" ]]; then
  log "sin cambios ($imagen)"
  exit 0
fi
log "hay imagen nueva: ${actual:0:19} -> ${nueva:0:19}"

# Partidas activas: no se toca nada. update.sh también lo revisa, pero aquí se registra como "pospuesto" y no como error.
estado="$(curl -fsS --max-time 10 -H "X-Ops-Clave: $clave" "$url/ops/estado")" || {
  log "no pude leer /ops/estado (¿OPS_CLAVE o el juego caído?); no actualizo" >&2
  exit 1
}
if ! tr -d ' \n' <<<"$estado" | grep -q '"partidasActivas":\[\]'; then
  if [[ "${DESPLIEGUE_ESTRICTO:-0}" == "1" ]]; then
    log "hay partida activa, vuelve a ejecutar el job cuando termine: $estado" >&2
    exit 3
  fi
  log "hay partidas activas; pospongo la actualización: $estado"
  exit 0
fi

log "sin partidas activas; actualizo con update.sh"
if ./update.sh; then
  log "actualización terminada"
  limpiar
else
  log "update.sh falló; revisa 'docker compose -f deploy/compose.yaml logs juego' (la imagen anterior sigue disponible para rollback)" >&2
  exit 1
fi
