#!/usr/bin/env bash
# Deploy Emerald Water stack: fresh build, recreate containers, prune stopped/old artifacts.
#
# Run from repo root:  ./scripts/deploy.sh
# Or from scripts/:     ./deploy.sh
# (Script finds repo root from its path; do not use "docker" as env COMPOSE — use DEPLOY_COMPOSE_CMD.)
#
# Requires: Docker Engine + Compose v2 ("docker compose") OR standalone "docker-compose".

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# Compose CLI: never use env name COMPOSE (some hosts set COMPOSE=docker, which turns
# "docker -f compose.yml" into invalid top-level "docker -f" and causes: unknown shorthand flag 'f').
if [[ -n "${DEPLOY_COMPOSE_CMD:-}" ]]; then
  read -r -a COMPOSE_BIN <<< "${DEPLOY_COMPOSE_CMD}"
elif docker compose version &>/dev/null; then
  COMPOSE_BIN=(docker compose)
elif command -v docker-compose &>/dev/null; then
  COMPOSE_BIN=(docker-compose)
else
  echo "Neither 'docker compose' nor 'docker-compose' is available. Install Docker Compose." >&2
  exit 1
fi

if [[ -f "$ROOT/docker-compose.override.yml" ]]; then
  COMPOSE_FILES=(-f "$ROOT/docker-compose.yml" -f "$ROOT/docker-compose.override.yml")
else
  COMPOSE_FILES=(-f "$ROOT/docker-compose.yml")
fi

FRONTEND_ENV="$ROOT/frontend/.env"
if [[ ! -f "$FRONTEND_ENV" ]]; then
  echo "Missing $FRONTEND_ENV — copy frontend/.env to frontend/.env and set values." >&2
  exit 1
fi
# Loads NEXT_PUBLIC_* for compose ${VAR} substitution in build.args (env_file alone does not).
ENV_FILE_ARGS=(--env-file "$FRONTEND_ENV")

echo "==> Using: ${COMPOSE_BIN[*]}"

echo "==> Building images (--no-cache)"
"${COMPOSE_BIN[@]}" "${ENV_FILE_ARGS[@]}" "${COMPOSE_FILES[@]}" build --no-cache

echo "==> Recreating and starting containers (detached)"
"${COMPOSE_BIN[@]}" "${ENV_FILE_ARGS[@]}" "${COMPOSE_FILES[@]}" up -d --force-recreate --remove-orphans

echo "==> Removing stopped containers (replaced by recreate)"
docker container prune -f

echo "==> Removing dangling images left after rebuild"
docker image prune -f

echo "==> Done. Status:"
"${COMPOSE_BIN[@]}" "${ENV_FILE_ARGS[@]}" "${COMPOSE_FILES[@]}" ps
