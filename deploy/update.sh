#!/usr/bin/env bash
# Actualiza el juego en el homelab sin perder partidas (ADR 0006, docs/11-operacion.md):
#   1. revisa /ops/estado y se niega si hay partidas activas;
#   2. pide un respaldo VACUUM INTO por /ops/respaldo;
#   3. baja la imagen de GHCR si JUEGO_IMAGEN está definida (o la construye con el Dockerfile), detiene el juego y corre "migrate";
#   4. levanta la versión nueva y espera /salud.
# Uso: deploy/update.sh            (actualización normal)
#      deploy/update.sh --primera-vez   (instalación nueva: el juego aún no responde)
set -euo pipefail

cd "$(dirname "$0")"

primera_vez=0
if [[ "${1:-}" == "--primera-vez" ]]; then
  primera_vez=1
fi

if [[ ! -f .env ]]; then
  echo "Falta deploy/.env. Copia deploy/.env.example y llénalo." >&2
  exit 1
fi

# Antes de tocar nada: .env válido y proyecto de Compose correcto (PROYECTO_ESPERADO la define el workflow).
./verificar-ambiente.sh

# Lee una variable del .env sin ejecutarlo.
valor() {
  # Quita el \r de un .env editado en Windows.
  grep -E "^$1=" .env | tail -n 1 | cut -d= -f2- | tr -d '\r' || true
}

puerto="$(valor JUEGO_PUERTO)"
clave="$(valor OPS_CLAVE)"
url="http://127.0.0.1:${puerto:-80}"
compose=(docker compose -f compose.yaml)

if [[ -z "$clave" || "$clave" == "cambia-esta-clave" ]]; then
  echo "OPS_CLAVE está vacía o es la del ejemplo en deploy/.env. Pon una clave propia." >&2
  exit 1
fi

if curl -fsS --max-time 5 "$url/salud" >/dev/null 2>&1; then
  echo "== Revisando partidas activas"
  estado="$(curl -fsS --max-time 10 -H "X-Ops-Clave: $clave" "$url/ops/estado")" || {
    echo "No pude leer /ops/estado. ¿OPS_CLAVE correcta?" >&2
    exit 1
  }
  if ! tr -d ' \n' <<<"$estado" | grep -q '"partidasActivas":\[\]'; then
    echo "Hay partidas activas: $estado" >&2
    echo "Termínalas (TerminarPartida) antes de actualizar." >&2
    exit 1
  fi

  echo "== Respaldo"
  respaldo="$(curl -fsS --max-time 120 -X POST -H "X-Ops-Clave: $clave" "$url/ops/respaldo")" || {
    echo "Falló el respaldo; no actualizo." >&2
    exit 1
  }
  echo "$respaldo"
elif [[ $primera_vez -eq 1 ]]; then
  echo "== Primera instalación: no hay juego corriendo, no hay nada que respaldar"
else
  echo "El juego no responde en $url." >&2
  echo "Si es la primera instalación usa --primera-vez; si no, revisa 'docker compose logs juego' antes de seguir." >&2
  exit 1
fi

echo "== Imagen nueva"
if [[ -n "$(valor JUEGO_IMAGEN)" ]]; then   # imagen de GHCR (tag o digest): se baja, no se construye
  "${compose[@]}" pull juego migrate
else
  "${compose[@]}" build juego migrate
fi

echo "== Migraciones"
"${compose[@]}" stop juego
"${compose[@]}" run --rm migrate

echo "== Arrancando"
"${compose[@]}" up -d juego
for _ in $(seq 1 30); do
  if curl -fsS --max-time 2 "$url/salud" >/dev/null 2>&1; then
    echo "Listo: $url"
    exit 0
  fi
  sleep 1
done

echo "El juego no respondió /salud en 30 s. Revisa: docker compose -f deploy/compose.yaml logs juego" >&2
exit 1
