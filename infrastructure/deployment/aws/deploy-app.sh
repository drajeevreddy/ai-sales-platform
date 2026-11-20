#!/usr/bin/env bash
# Step 3 — Ship the app to the EC2 instance: package source, install, build,
#          provision the database (roles + migrations + RLS), and run as systemd
#          services behind nginx.
#
# Run:  bash deploy-app.sh
#       DEMO_SEED=1 bash deploy-app.sh   (also seed the demo organisation)
set -euo pipefail
cd "$(dirname "$0")"
DEPLOY_DIR="$(pwd)"
REPO_ROOT="$(cd "$DEPLOY_DIR/../../.." && pwd)"
source ./env.sh
require_aws

[[ -f "$SECRETS_FILE" ]] || fail "Run setup-rds.sh and setup-ec2.sh first"
[[ -n "${DB_ENDPOINT:-}" && -n "${EC2_PUBLIC_IP:-}" && -n "${DB_PASSWORD:-}" ]] || fail "Secrets incomplete; re-run setup-rds.sh"
KEY_FILE="$DEPLOY_DIR/.aisales-deploy.pem"
[[ -f "$KEY_FILE" ]] || fail "Missing $KEY_FILE"
SSH="ssh -i $KEY_FILE -o StrictHostKeyChecking=no"
SCP="scp -i $KEY_FILE -o StrictHostKeyChecking=no"
REMOTE="ec2-user@$EC2_PUBLIC_IP"
set -a; source "$SECRETS_FILE"; set +a

# ---------------------------------------------------------------------------
# 1. Package the working tree (no node_modules, build output, or secrets)
# ---------------------------------------------------------------------------
echo "==> Packaging source from $REPO_ROOT..."
cd "$REPO_ROOT"   # tar paths below are repo-root relative; DEPLOY_DIR is absolute
TARBALL="/tmp/aisales-src.tar.gz"
tar --exclude='node_modules' --exclude='.next' --exclude='.env' \
    --exclude='.env.local' --exclude='.env.development' --exclude='.env.test' \
    --exclude='.env.production' \
    --exclude='*.pem' --exclude='.aws-secrets.env' --exclude='.git' \
    --exclude='dist' --exclude='.impeccable' --exclude='.turbo' \
    --exclude='coverage' --exclude='.pytest_cache' --exclude='.venv' \
    --exclude='__pycache__' --exclude='.ruff_cache' --exclude='.mypy_cache' \
    --exclude='*.tsbuildinfo' \
    -czf "$TARBALL" \
    apps packages database docs infrastructure/deployment/aws \
    AGENTS.md ARCHITECTURE.md TASKS.md README.md package.json \
    pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json .env.example \
    eslint.config.mjs .prettierrc
echo "    $(du -h "$TARBALL" | cut -f1)"

# App-user password (tenant runtime role) — generated once, reused on redeploys.
APP_USER_PASSWORD="${DB_PASSWORD_APP_USER:-$(gen_secret)}"
save_secret DB_PASSWORD_APP_USER "$APP_USER_PASSWORD"
set -a; source "$SECRETS_FILE"; set +a

# ---------------------------------------------------------------------------
# 2. Upload
# ---------------------------------------------------------------------------
echo "==> Uploading to $REMOTE..."
$SCP "$TARBALL" "$REMOTE:/tmp/app.tar.gz"
$SCP "$DEPLOY_DIR/aisales-api.service" "$DEPLOY_DIR/aisales-web.service" \
  "$DEPLOY_DIR/aisales-purge.service" "$DEPLOY_DIR/aisales-purge.timer" "$REMOTE:/tmp/"

# ---------------------------------------------------------------------------
# 3. Extract + write environment (secrets generated ON the box)
# ---------------------------------------------------------------------------
echo "==> Extracting and writing environment..."
$SSH "$REMOTE" DB_MASTER_USER="$DB_MASTER_USER" DB_MAIN_DB="$DB_MAIN_DB" DB_PASSWORD="$DB_PASSWORD" DB_ENDPOINT="$DB_ENDPOINT" EC2_PUBLIC_IP="$EC2_PUBLIC_IP" APP_USER_PASSWORD="$APP_USER_PASSWORD" bash -s <<'REMOTE_SETUP'
set -euo pipefail
sudo mkdir -p /opt/app
# Older kit versions extracted into /opt; remove those strays so pnpm resolves
# the workspace from /opt/app (and cannot try to write /opt/node_modules).
sudo rm -rf /opt/apps /opt/packages /opt/database /opt/docs /opt/infrastructure \
  /opt/AGENTS.md /opt/ARCHITECTURE.md /opt/TASKS.md /opt/README.md /opt/package.json \
  /opt/pnpm-workspace.yaml /opt/pnpm-lock.yaml /opt/tsconfig.base.json /opt/.env.example \
  /opt/eslint.config.mjs /opt/.prettierrc
sudo rm -rf /opt/app/apps /opt/app/packages /opt/app/database /opt/app/docs /opt/app/infrastructure
sudo tar -xzf /tmp/app.tar.gz -C /opt/app
# Never trust local incremental-build caches: with a stale .tsbuildinfo, nest
# build can skip emitting dist entirely and the API service then cannot start.
find /opt/app -name '*.tsbuildinfo' -delete
sudo chown -R ec2-user:ec2-user /opt/app
cd /opt/app
# Regenerating these on every redeploy would silently revoke every session and
# make existing encrypted credentials/TOTP secrets undecryptable. Reuse them.
existing_secret() { grep -m1 "^$1=" .env 2>/dev/null | cut -d= -f2- || true; }
JWT_ACCESS_SECRET="$(existing_secret JWT_ACCESS_SECRET)"; [[ -n "$JWT_ACCESS_SECRET" ]] || JWT_ACCESS_SECRET="$(openssl rand -hex 48)"
JWT_REFRESH_SECRET="$(existing_secret JWT_REFRESH_SECRET)"; [[ -n "$JWT_REFRESH_SECRET" ]] || JWT_REFRESH_SECRET="$(openssl rand -hex 48)"
CREDENTIAL_ENCRYPTION_KEY="$(existing_secret CREDENTIAL_ENCRYPTION_KEY)"; [[ -n "$CREDENTIAL_ENCRYPTION_KEY" ]] || CREDENTIAL_ENCRYPTION_KEY="$(openssl rand -hex 32)"
METRICS_TOKEN="$(existing_secret METRICS_TOKEN)"; [[ -n "$METRICS_TOKEN" ]] || METRICS_TOKEN="$(openssl rand -hex 24)"

cat > .env <<ENV
NODE_ENV=production
PORT=4000
LOG_LEVEL=info
REDIS_URL=redis://localhost:6379
JWT_ACCESS_SECRET=${JWT_ACCESS_SECRET}
JWT_REFRESH_SECRET=${JWT_REFRESH_SECRET}
ACCESS_TOKEN_TTL_SECONDS=900
REFRESH_TOKEN_TTL_SECONDS=2592000
CREDENTIAL_ENCRYPTION_KEY=${CREDENTIAL_ENCRYPTION_KEY}
METRICS_TOKEN=${METRICS_TOKEN}
AGENT_LLM_PROVIDER=mock
DATABASE_URL=postgresql://${DB_MASTER_USER}:$(python3 -c "import urllib.parse,sys;print(urllib.parse.quote(sys.argv[1], safe=''))" "$DB_PASSWORD")@${DB_ENDPOINT}:5432/${DB_MAIN_DB}?schema=public
DATABASE_TENANT_URL=postgresql://app_user:$(python3 -c "import urllib.parse,sys;print(urllib.parse.quote(sys.argv[1], safe=''))" "$APP_USER_PASSWORD")@${DB_ENDPOINT}:5432/${DB_MAIN_DB}?schema=public
APP_BASE_URL=http://${EC2_PUBLIC_IP}
WEB_APP_ORIGIN=http://${EC2_PUBLIC_IP}
# This deployment has no TLS yet: browsers discard Secure cookies over HTTP,
# which would make every authenticated request 401. Flip to true after adding
# a domain + certbot and switching APP_BASE_URL/WEB_APP_ORIGIN to https.
COOKIE_SECURE=false
API_ORIGIN=http://localhost:4000
ENV
chmod 600 .env
echo "environment written"
REMOTE_SETUP

# ---------------------------------------------------------------------------
# 4. Database roles: app_owner (platform client) + app_user (tenant, RLS-bound)
#    RDS master user owns the databases and tables; see ADR-0002.
# ---------------------------------------------------------------------------
echo "==> Creating database roles..."
$SSH "$REMOTE" APP_USER_PASSWORD="$APP_USER_PASSWORD" bash -s <<'REMOTE_DB'
set -euo pipefail
cd /opt/app
set -a; source .env; set +a
# psql accepts a URL directly; strip Prisma's ?schema parameter. The password
# is passed as a psql variable so no shell or SQL quoting is needed.
PSQL_URL="${DATABASE_URL%%\?*}"
psql "$PSQL_URL" -v ON_ERROR_STOP=1 -w -v app_pw="$APP_USER_PASSWORD" <<'SQL'
SELECT 'CREATE ROLE app_owner LOGIN PASSWORD ' || quote_literal(:'app_pw')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_owner')
\gexec
SELECT 'ALTER ROLE app_owner LOGIN PASSWORD ' || quote_literal(:'app_pw')
WHERE EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_owner')
\gexec
SELECT 'CREATE ROLE app_user LOGIN PASSWORD ' || quote_literal(:'app_pw')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_user')
\gexec
SELECT 'ALTER ROLE app_user LOGIN PASSWORD ' || quote_literal(:'app_pw')
WHERE EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_user')
\gexec
SQL
REMOTE_DB

# ---------------------------------------------------------------------------
# 5. Install + build on the instance (2G swap makes this fit 1GB RAM)
# ---------------------------------------------------------------------------
echo "==> Installing dependencies and building (~5-12 min)..."
$SSH "$REMOTE" bash -s <<'REMOTE_BUILD'
set -euo pipefail
cd /opt/app
pnpm install --frozen-lockfile 2>&1 | tail -2
echo "==> build: prisma generate"
pnpm --filter @platform/db exec prisma generate --schema=prisma/schema.prisma 2>&1 | tail -1
echo "==> build: packages"
pnpm --filter @platform/db build
pnpm --filter @platform/config build
pnpm --filter @platform/shared-types build
echo "==> build: api"
pnpm --filter @platform/api build
echo "==> build: web"
cd apps/web
NODE_OPTIONS="--max-old-space-size=1400" pnpm exec next build 2>&1 | tail -3
cd /opt/app
test -f apps/api/dist/main.js || { echo "API build did not emit dist/main.js" >&2; exit 1; }
test -f apps/web/.next/BUILD_ID || { echo "Web build did not emit .next/BUILD_ID" >&2; exit 1; }
echo "==> build artifacts verified"
REMOTE_BUILD

# ---------------------------------------------------------------------------
# 6. Migrations + RLS (run as master; RLS/grants applied via script)
# ---------------------------------------------------------------------------
echo "==> Applying migrations + RLS..."
$SSH "$REMOTE" bash -s <<'REMOTE_DB2'
set -euo pipefail
cd /opt/app
set -a; source .env; set +a
pnpm --filter @platform/db exec prisma migrate deploy --schema=prisma/schema.prisma 2>&1 | tail -2
DATABASE_RLS_URL="$DATABASE_URL" bash packages/db/scripts/apply-rls.sh 2>&1 | tail -1
bash packages/db/scripts/verify-rls.sh 2>&1 | tail -1
REMOTE_DB2

# Optional: demo organisation (clearly labelled DEMO DATA)
if [[ "${DEMO_SEED:-0}" == "1" ]]; then
  echo "==> Seeding demo organisation..."
  $SSH "$REMOTE" bash -s <<'REMOTE_DEMO'
set -euo pipefail
cd /opt/app
set -a; source .env; set +a
# The seeder generates an Argon2id hash on the box.
node --experimental-default-type=module packages/db/scripts/seed-demo.mjs 2>&1 | tail -5 || echo "Demo seed skipped (fix locally and redeploy)."
REMOTE_DEMO
fi

# ---------------------------------------------------------------------------
# 7. Services + nginx + health
# ---------------------------------------------------------------------------
echo "==> Installing services and starting..."
$SSH "$REMOTE" bash -s <<'REMOTE_SERVICES'
set -euo pipefail
sudo mv /tmp/aisales-api.service /etc/systemd/system/aisales-api.service
sudo mv /tmp/aisales-web.service /etc/systemd/system/aisales-web.service
sudo mv /tmp/aisales-purge.service /etc/systemd/system/aisales-purge.service
sudo mv /tmp/aisales-purge.timer /etc/systemd/system/aisales-purge.timer
sudo systemctl daemon-reload
# `enable --now` is a no-op when a service is already running: always restart so
# a redeploy actually picks up newly built code (and env changes).
sudo systemctl enable aisales-api aisales-web
sudo systemctl restart aisales-api
sleep 4
sudo systemctl restart aisales-web
# Daily deletion-purge job (14-day grace period; see aisales-purge.timer).
sudo systemctl enable --now aisales-purge.timer
sudo systemctl reload nginx
sleep 4
echo "api: $(curl -s http://localhost:4000/api/v1/health || true)"
echo "web: $(curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/ || true)"
echo "ready: $(curl -s http://localhost:4000/api/v1/health/ready || true)"
# nginx itself answers :80 even when its upstream is down, so check upstreams.
curl -fsS http://localhost:4000/api/v1/health/ready >/dev/null
curl -fsS -o /dev/null http://localhost:3000/
REMOTE_SERVICES

cat <<EOF

✔ Deployed
  URL:       http://$EC2_PUBLIC_IP
  Demo login: DEMO_SEED=1 (if seeded), then "Use the demo account" on /login
  SSH:       ssh -i $KEY_FILE ec2-user@$EC2_PUBLIC_IP
  Services:  sudo systemctl status aisales-api aisales-web
  Logs:      journalctl -u aisales-api -f | journalctl -u aisales-web -f

Note: HTTP only (no domain attached). When you add a domain: terminate TLS in
nginx (certbot), then set APP_BASE_URL/WEB_APP_ORIGIN to the https URL and
restart the services.
EOF
