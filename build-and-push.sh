#!/bin/bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

echo "🚀 Building and pushing Docker images..."

if [[ ! -f "$ROOT/frontend/.env.docker" ]]; then
  echo "Missing frontend/.env.docker — copy frontend/.env.docker.example and set values." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1091
source "$ROOT/frontend/.env.docker"
set +a

# Backend
echo "🔹 Building Backend..."
docker buildx build \
  --platform linux/amd64 \
  --no-cache \
  -t anish1144/emerald-water-backend:latest \
  --push ./backend

# Frontend (NEXT_PUBLIC_* are baked in at build time - must pass all)
echo "🔹 Building Frontend..."
docker buildx build \
  --platform linux/amd64 \
  --no-cache \
  --build-arg "NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}" \
  --build-arg "NEXT_PUBLIC_SMARTT_API_URL=${NEXT_PUBLIC_SMARTT_API_URL}" \
  --build-arg "NEXT_PUBLIC_SMARTT_API_KEY=${NEXT_PUBLIC_SMARTT_API_KEY}" \
  --build-arg "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=${NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY}" \
  -t anish1144/bottle:latest \
  --push ./frontend

echo "✅ Build & Push Completed Successfully!"
