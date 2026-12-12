#!/usr/bin/env bash
# Crea el AMBIENTE DE DESARROLLO en el homelab, separado de producción (docs/14-ambiente-desarrollo.md).
# Se corre UNA vez, con sudo, desde el clon de la rama develop:
#   sudo git clone --branch develop https://github.com/GDeGilberto/cien-chamacos-dijeron.git /opt/cien-chamacos-dev
#   sudo bash /opt/cien-chamacos-dev/deploy/crear-ambiente-dev.sh [--https] [--puerto 8081]
#
# Qué hace: genera un deploy/.env propio (PIN y clave al azar, que se muestran SOLO en esta pantalla), crea la carpeta
# de datos aparte, comprueba que Docker ve este ambiente como un proyecto distinto del de producción y lo arranca con
# update.sh --primera-vez. No toca producción: otro clon, otro puerto, otros datos, otro nombre de proyecto.
# Se niega a correr si ya existe un deploy/.env (no pisa nada) o si el puerto está ocupado.
set -euo pipefail

DATOS="/opt/cien-chamacos-dev-datos"
PROYECTO="cien-chamacos-dev"
IMAGEN="ghcr.io/gdegilberto/cien-chamacos-dijeron:latest"
MIGRATE="ghcr.io/gdegilberto/cien-chamacos-dijeron-migrate:latest"
PUERTO=8081
HTTPS=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --https) HTTPS=1; shift ;;
    --puerto) PUERTO="${2:-}"; shift 2 ;;
    *) echo "Opción desconocida: $1 (usa --https o --puerto N)" >&2; exit 1 ;;
  esac
done

[[ "$PUERTO" =~ ^[0-9]+$ ]] && (( PUERTO >= 1024 && PUERTO <= 65535 )) || { echo "Puerto inválido: '$PUERTO'" >&2; exit 1; }
[[ $EUID -eq 0 ]] || { echo "Corre este script con sudo." >&2; exit 1; }
command -v docker >/dev/null || { echo "No encuentro docker." >&2; exit 1; }
docker compose version >/dev/null 2>&1 || { echo "No encuentro 'docker compose'." >&2; exit 1; }

cd "$(dirname "$0")"
RAIZ="$(cd .. && pwd)"

# Nunca sobre el clon de producción.
if [[ "$RAIZ" == "/opt/cien-chamacos" ]]; then
  echo "Este es el clon de PRODUCCIÓN ($RAIZ). Usa un clon aparte (por ejemplo /opt/cien-chamacos-dev)." >&2
  exit 1
fi
rama="$(git -C "$RAIZ" rev-parse --abbrev-ref HEAD 2>/dev/null || true)"
if [[ "$rama" != "develop" ]]; then
  echo "El clon está en la rama '${rama:-desconocida}', no en develop. Abortó para no mezclar ambientes." >&2
  exit 1
fi
if [[ -e .env ]]; then
  echo "Ya existe deploy/.env aquí; no lo piso. Si quieres rehacerlo, renómbralo y vuelve a correr el script." >&2
  exit 1
fi
if ss -ltn 2>/dev/null | awk '{print $4}' | grep -Eq "[:.]${PUERTO}$"; then
  echo "El puerto $PUERTO ya está ocupado. Elige otro con --puerto." >&2
  exit 1
fi

azar() { head -c "$1" /dev/urandom | od -An -tx1 | tr -d ' \n'; }
pin() {
  local n
  while :; do
    n=$(( $(od -An -N4 -tu4 /dev/urandom | tr -d ' ') % 10000 ))
    n="$(printf '%04d' "$n")"
    # Nada de PIN triviales (0000, 1111, 1234...).
    case "$n" in
      0000|1111|2222|3333|4444|5555|6666|7777|8888|9999|1234|4321) ;;
      *) echo "$n"; return ;;
    esac
  done
}
PIN_STAFF="$(pin)"
PIN_PRES="$(pin)"
while [[ "$PIN_PRES" == "$PIN_STAFF" ]]; do PIN_PRES="$(pin)"; done
CLAVE="$(azar 24)"

echo "== Carpeta de datos: $DATOS"
mkdir -p "$DATOS"
# Preguntas de ejemplo para que el ambiente arranque con algo que jugar (no pisa un archivo existente).
if [[ ! -e "$DATOS/preguntas.csv" && -f preguntas-ejemplo.csv ]]; then
  cp preguntas-ejemplo.csv "$DATOS/preguntas.csv"
fi
chown -R 1654:1654 "$DATOS"

echo "== deploy/.env"
umask 077
{
  echo "# Ambiente de DESARROLLO (generado por crear-ambiente-dev.sh). No se sube al repo."
  echo "COMPOSE_PROJECT_NAME=$PROYECTO"
  echo "JUEGO_PUERTO=$PUERTO"
  echo "JUEGO_DATOS=$DATOS"
  echo "PIN_STAFF=$PIN_STAFF"
  echo "PIN_PRESENTADOR=$PIN_PRES"
  echo "OPS_CLAVE=$CLAVE"
  echo "JUEGO_IMAGEN=$IMAGEN"
  echo "MIGRATE_IMAGEN=$MIGRATE"
  if [[ $HTTPS -eq 1 ]]; then echo "Juego__CookieSegura=true"; fi
} > .env
chmod 600 .env

echo "== Comprobando que Docker lo ve como un proyecto distinto de producción"
nombre="$(docker compose -f compose.yaml config 2>/dev/null | awk '/^name:/ {print $2; exit}')"
if [[ "$nombre" != "$PROYECTO" ]]; then
  echo "Docker usa el nombre de proyecto '$nombre' y no '$PROYECTO': se pisaría con producción. NO arranco." >&2
  echo "Dejé deploy/.env sin arrancar nada; avísame esto tal cual para ajustarlo." >&2
  exit 1
fi

echo "== Arrancando (update.sh --primera-vez)"
./update.sh --primera-vez

cat <<FIN

Ambiente de desarrollo listo en http://127.0.0.1:$PUERTO (desde la red local: http://<ip-del-homelab>:$PUERTO)

  PIN staff:       $PIN_STAFF
  PIN presentador: $PIN_PRES
  (la clave de /ops quedó solo en $(pwd)/.env)

Anota los PIN ahora: no se vuelven a mostrar aquí, pero siguen en $(pwd)/.env.
Producción no se tocó. Para actualizar este ambiente: sudo $(pwd)/update.sh
FIN
