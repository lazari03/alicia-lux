#!/usr/bin/env bash
# Pull the latest main and rebuild on the Hetzner server.
#   ./deploy/deploy.sh            # app only (Caddy already installed on the host)
#   WITH_CADDY=1 ./deploy/deploy.sh   # also run the bundled Caddy container
set -euo pipefail
cd "$(dirname "$0")/.."

[[ -f .env.production ]] || { echo "✗ Create .env.production first (cp .env.example .env.production)" >&2; exit 1; }
set -a; source .env.production; set +a

git pull --ff-only
# Never switch traffic to checkout code without its reservation RPC.
psql "$SUPABASE_DB_URL" --no-psqlrc -v ON_ERROR_STOP=1 -qAtc \
  "select 'public.reserve_checkout(uuid,text,jsonb)'::regprocedure" >/dev/null || {
    echo "Checkout schema unavailable. Verify SUPABASE_DB_URL and apply migration 0006 before deploying." >&2
    exit 1
  }
PROFILE=(); [[ "${WITH_CADDY:-}" == 1 ]] && PROFILE=(--profile caddy)

docker compose "${PROFILE[@]}" build shop
docker compose "${PROFILE[@]}" up -d --remove-orphans
docker image prune -f >/dev/null

for i in {1..30}; do
  if curl -fsS -o /dev/null http://127.0.0.1:3000/api/health; then echo "✓ Alicia Lux is live"; exit 0; fi
  sleep 2
done
echo "✗ The app did not come up — check: docker compose logs shop" >&2
exit 1
