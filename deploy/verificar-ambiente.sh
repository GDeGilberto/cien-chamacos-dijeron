#!/usr/bin/env bash
# Revisa, ANTES de detener o recrear nada, que deploy/.env es válido y que Docker Compose va a usar el proyecto
# correcto. Lo llaman update.sh y actualizar-auto.sh (docs/11-operacion.md, "Despliegue continuo").
#
# Por qué existe: el nombre del proyecto de desarrollo sale de COMPOSE_PROJECT_NAME en su .env. Una línea dañada
# (por ejemplo "iCOMPOSE_PROJECT_NAME=...") hacía que Compose usara el nombre por defecto del archivo, que es el de
# producción, y el despliegue de desarrollo detenía el contenedor de producción.
#
#   1. cada línea del .env debe ser vacía, comentario o CLAVE=valor (no se imprime su contenido: puede traer secretos);
#   2. si PROYECTO_ESPERADO está definida (la pone el workflow: cien-chamacos-dev o cien-chamacos), el proyecto que
#      resuelve Compose debe ser exactamente ese.
# Uso: deploy/verificar-ambiente.sh [carpeta-de-deploy]
set -euo pipefail

cd "${1:-$(dirname "$0")}"

if [[ ! -f .env ]]; then
  echo "verificar-ambiente: falta deploy/.env" >&2
  exit 1
fi

# Quita el \r de un .env editado en Windows antes de revisar.
malas="$(tr -d '\r' < .env | grep -n -v -E '^[[:space:]]*($|#|[A-Za-z_][A-Za-z0-9_]*=)' | cut -d: -f1 | paste -sd, - || true)"
if [[ -n "$malas" ]]; then
  echo "verificar-ambiente: deploy/.env tiene líneas que no son CLAVE=valor, comentario ni vacías (línea(s) $malas). No sigo." >&2
  exit 1
fi

if [[ -n "${PROYECTO_ESPERADO:-}" ]]; then
  proyecto="$(docker compose -f compose.yaml config --format json 2>/dev/null | grep -m1 -E '^  "name":' | sed -E 's/^  "name": *"([^"]*)".*/\1/' || true)"
  if [[ "$proyecto" != "$PROYECTO_ESPERADO" ]]; then
    echo "verificar-ambiente: Compose usaría el proyecto '${proyecto:-?}' y se esperaba '$PROYECTO_ESPERADO'. No detengo ni recreo nada." >&2
    echo "verificar-ambiente: revisa COMPOSE_PROJECT_NAME en deploy/.env." >&2
    exit 1
  fi
fi
