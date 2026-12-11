#!/usr/bin/env bash
# Builds one Next app twice (the checked-out main as "before", then with the PR's next.config.ts as
# "after"), seeds one database, and screenshots the app from three server starts
# (before1, after, before2) against the same data. Usage: run-app.sh <shop|art|account|shop-admin> <after-sha>
set -euo pipefail

APP="$1"
AFTER_SHA="$2"
ROOT="${PERF_ROOT:-/tmp/perf}"
LOGS="$ROOT/logs"
mkdir -p "$LOGS" "$ROOT/shots"
BEFORE_SHA="$(git rev-parse HEAD)"
CONFIG="apps/$APP/next.config.ts"

# Process ids listening on a port (ss ships with the runner; lsof may not).
port_pids() { ss -ltnpH "sport = :$1" 2>/dev/null | grep -o 'pid=[0-9]*' | cut -d= -f2 | sort -u; }
# Stops whatever listens on the port and waits until it is really free; a server left behind would
# answer the next run with the wrong build.
kill_port() {
  port_pids "$1" | xargs -r kill 2>/dev/null || true
  for _ in $(seq 1 10); do [ -z "$(port_pids "$1")" ] && return 0; sleep 1; done
  port_pids "$1" | xargs -r kill -9 2>/dev/null || true
  for _ in $(seq 1 10); do [ -z "$(port_pids "$1")" ] && return 0; sleep 1; done
  echo "::error::port $1 is still in use"; exit 1
}
wait_for() { npx --yes wait-on "$@" --timeout 180000; }

# ---- per-app environment, taken from the repository's own browser gates ----
export APP_ENV=development
export ALLOW_HTTP_COOKIES=true
export REQUIRE_EMAIL_VERIFICATION=false
export OIDC_ISSUER_URL=http://localhost:3003
export OIDC_INTERNAL_BASE_URL=http://localhost:3003
export SHOP_API_BASE_URL=http://localhost:3011
export SHOP_API_PUBLIC_BASE_URL=http://localhost:3011
export SHOP_API_BFF_TOKEN=ci-shop-api-bff-token-at-least-32-characters
export LAX_BID_PUBLIC_URL=http://localhost:3000
export SHOP_PORTAL_OWNERSHIP_ENABLED=true
export PLAYWRIGHT_E2E=1
export PERF_APP="$APP" PERF_ROOT="$ROOT"
export AUTH_BASE_URL=http://localhost:3003

case "$APP" in
  shop)
    PORT_APP=3020
    export OIDC_CLIENT_ID=lax-shop-web
    export OIDC_CLIENT_SECRET=ci-shop-identity-client-secret-at-least-32
    export OIDC_REDIRECT_URI=http://localhost:3010/auth/callback
    export OIDC_POST_LOGOUT_REDIRECT_URI=http://localhost:3020/signed-out
    export SHOP_STOREFRONT_URL=http://localhost:3020
    export LAX_SHOP_STOREFRONT_URL=http://localhost:3020
    export SESSION_SECRET=ci-shop-identity-session-secret-at-least-32
    BUILD_BACKENDS=(--filter=@auction/auth-app --filter=@auction/shop-identity --filter=@auction/shop-api)
    CLIENTS="lax-shop-web"
    ;;
  art)
    PORT_APP=3050
    export OIDC_CLIENT_ID=lax-art-web
    export OIDC_CLIENT_SECRET=ci-art-identity-client-secret-at-least-32
    export OIDC_REDIRECT_URI=http://localhost:3051/auth/callback
    export OIDC_POST_LOGOUT_REDIRECT_URI=http://localhost:3050/
    export SHOP_STOREFRONT_URL=http://localhost:3050
    export SESSION_SECRET=ci-art-identity-session-secret-at-least-32
    export ART_IDENTITY_BASE_URL=http://localhost:3051
    export ART_IDENTITY_INTERNAL_BASE_URL=http://localhost:3051
    export LAX_ART_PUBLIC_URL=http://localhost:3050
    export LAX_ART_ORIGIN=http://localhost:3050
    export LAX_SHOP_STOREFRONT_URL=http://localhost:3020
    export SHOP_EDITORIAL_ENABLED=true
    export SHOP_EDITORIAL_PREVIEW_SECRET=ci-editorial-preview-secret-minimum-32-chars
    export ART_EDITORIAL_ENABLED=true
    export SHOP_PAYOUTS_ENABLED=false
    export CARD_FIXTURE_REVIEW=1
    export LAX_FIXTURE_ROUTES=1
    ART_REVALIDATE_SECRET=ci-art-revalidate-secret-at-least-32-characters
    BUILD_BACKENDS=(--filter=@auction/auth-app --filter=@auction/shop-identity --filter=@auction/shop-api)
    CLIENTS="lax-art-web"
    ;;
  account)
    PORT_APP=3040
    export OIDC_CLIENT_ID=lax-account-web
    export OIDC_CLIENT_SECRET_LAX_ACCOUNT_WEB=ci-account-web-client-secret-at-least-32
    export LAX_ACCOUNT_PUBLIC_ORIGIN=http://localhost:3040
    export LAX_ACCOUNT_SESSION_ENCRYPTION_KEY=ci-account-session-key-0123456789abcdef
    export LAX_BID_API_URL=http://localhost:3001
    export LAX_SHOP_API_URL=http://localhost:3011
    export LAX_SHOP_PUBLIC_URL=http://localhost:3020
    export LAX_ART_PUBLIC_URL=http://localhost:3050
    export API_PUBLIC_URL=http://localhost:3001
    export SHOP_API_INTERNAL_BASE_URL=http://localhost:3011
    export SHOP_PAYOUTS_ENABLED=true
    export SHOP_VAT_STANDARD_RATE_BP=2000
    export ACCOUNT_E2E_COLLECTOR_EMAIL=collector@lax.bid
    export ACCOUNT_E2E_COLLECTOR_PASSWORD='Password123!'
    BUILD_BACKENDS=(--filter=@auction/auth-app --filter=@auction/api --filter=@auction/shop-api)
    CLIENTS="lax-account-web"
    ;;
  shop-admin)
    PORT_APP=3030
    export OIDC_CLIENT_SECRET_LAX_SHOP_ADMIN=ci-shop-admin-client-secret-at-least-32-chars
    export PLAYWRIGHT_STAFF_EMAIL=admin@lax.bid
    export PLAYWRIGHT_STAFF_PASSWORD='Password123!'
    BUILD_BACKENDS=(--filter=@auction/auth-app --filter=@auction/shop-api)
    CLIENTS="lax-shop-admin"
    ;;
  *) echo "unknown app $APP"; exit 2 ;;
esac
export PLAYWRIGHT_BASE_URL="http://localhost:$PORT_APP"

# ---- database ----
pnpm --filter @auction/db... build
pnpm --filter @auction/db db:migrate
pnpm --filter @auction/db db:seed:local
if [ "$APP" = account ]; then
  pnpm --filter @auction/db db:seed:demo-full
  pnpm --filter @auction/db db:seed:check-accounts
fi
DATABASE_URL_OWNER="$DATABASE_URL" pnpm --filter @auction/db db:roles
DATABASE_URL_AUTH="$DATABASE_URL" OIDC_CLIENT_IDS="$CLIENTS" \
  OIDC_CLIENT_SECRET_LAX_SHOP_WEB="${OIDC_CLIENT_SECRET:-x}" \
  OIDC_CLIENT_SECRET_LAX_ART_WEB="${OIDC_CLIENT_SECRET:-x}" \
  OIDC_CLIENT_SECRET_LAX_ACCOUNT_WEB="${OIDC_CLIENT_SECRET_LAX_ACCOUNT_WEB:-x}" \
  OIDC_CLIENT_SECRET_LAX_SHOP_ADMIN="${OIDC_CLIENT_SECRET_LAX_SHOP_ADMIN:-x}" \
  pnpm --filter @auction/db db:configure-oidc-clients

# ---- build twice: main as it is, then with the PR's config for this app only ----
git diff --name-only "$BEFORE_SHA" "$AFTER_SHA" -- "$CONFIG" | grep -qx "$CONFIG" \
  || { echo "::error::$CONFIG does not differ between main and the PR head"; exit 1; }
export NODE_OPTIONS=--max-old-space-size=6144

echo "::group::build before"
pnpm turbo run build "${BUILD_BACKENDS[@]}" "--filter=@auction/$APP" 2>&1 | tee "$LOGS/build-before.log"
echo "::endgroup::"
mv "apps/$APP/.next" "$ROOT/next-before"

git checkout "$AFTER_SHA" -- "$CONFIG"
echo "::group::build after"
pnpm turbo run build "--filter=@auction/$APP" 2>&1 | tee "$LOGS/build-after.log"
echo "::endgroup::"
mv "apps/$APP/.next" "$ROOT/next-after"

use_side() { # before|after: the build output and the config that made it
  rm -rf "apps/$APP/.next"
  cp -a "$ROOT/next-$1" "apps/$APP/.next"
  if [ "$1" = before ]; then git checkout "$BEFORE_SHA" -- "$CONFIG"; else git checkout "$AFTER_SHA" -- "$CONFIG"; fi
}

# ---- seed data that needs the built backends, start them ----
start_backends() {
  PORT=3003 pnpm --filter @auction/auth-app start > "$LOGS/auth.log" 2>&1 &
  case "$APP" in
    shop)
      PORT=3010 pnpm --filter @auction/shop-identity start > "$LOGS/shop-identity.log" 2>&1 &
      PORT=3011 pnpm --filter @auction/shop-api start > "$LOGS/shop-api.log" 2>&1 &
      wait_for http://localhost:3003/health/live http://localhost:3010/health/ready http://localhost:3011/health/ready
      ;;
    art)
      PORT=3051 pnpm --filter @auction/shop-identity start > "$LOGS/art-identity.log" 2>&1 &
      PORT=3011 pnpm --filter @auction/shop-api start > "$LOGS/shop-api.log" 2>&1 &
      wait_for http://localhost:3003/health/live http://localhost:3051/health/ready http://localhost:3011/health/ready
      ;;
    account)
      PORT=3001 pnpm --filter @auction/api start > "$LOGS/api.log" 2>&1 &
      PORT=3011 pnpm --filter @auction/shop-api start > "$LOGS/shop-api.log" 2>&1 &
      wait_for http://localhost:3003/health/live http://localhost:3001/health/live http://localhost:3011/health/ready
      ;;
    shop-admin)
      wait_for http://localhost:3003/health/live
      ;;
  esac
}
start_backends

case "$APP" in
  shop) pnpm --filter @auction/shop-api seed:catalogue ;;
  art) pnpm --filter @auction/shop-api seed:catalogue; pnpm --filter @auction/shop-api seed:editorial-showcase ;;
  account)
    SHOP_ACCEPTANCE_PORTAL_SUBJECT_ID=9de00000-0000-4000-8000-000000000001 \
    SHOP_ACCEPTANCE_PORTAL_DISPLAY_NAME="Charlotte Hayes" \
      bash -c 'pnpm --filter @auction/shop-api seed:catalogue && pnpm --filter @auction/shop-api seed:acceptance-portal'
    ;;
  shop-admin) ;;
esac

start_app() {
  [ -n "$(port_pids "$PORT_APP")" ] && { echo "::error::port $PORT_APP busy before start"; exit 1; }
  echo "serving $1 with build id $(cat "apps/$APP/.next/BUILD_ID")"
  case "$APP" in
    shop-admin)
      SHOP_API_BASE_URL=http://localhost:3012 \
      SHOP_ADMIN_PUBLIC_ORIGIN=http://localhost:3030 \
      SHOP_ADMIN_INTERNAL_URL=http://127.0.0.1:3030 \
      OIDC_CLIENT_ID=lax-shop-admin \
      SHOP_ADMIN_SESSION_ENCRYPTION_KEY=ci-shop-admin-session-key-0123456789abcdef \
        pnpm --filter @auction/shop-admin start > "$LOGS/app-$1.log" 2>&1 &
      wait_for http://127.0.0.1:3030/health/live
      ;;
    art)
      ART_REVALIDATE_SECRET="$ART_REVALIDATE_SECRET" pnpm --filter @auction/art start > "$LOGS/app-$1.log" 2>&1 &
      wait_for http://localhost:3050/health/live
      ;;
    *)
      pnpm --filter "@auction/$APP" start > "$LOGS/app-$1.log" 2>&1 &
      wait_for "http://localhost:$PORT_APP/health/live"
      ;;
  esac
}

# The staff stack seeds roles and starts its own shop-api (:3012) and LAX Admin (:3030); the
# first admin it starts is stopped again so each run below starts the app the same way.
if [ "$APP" = shop-admin ]; then
  use_side before
  E2E_LOG_DIR="$LOGS" bash scripts/ci/start-lax-admin-stack.sh
  kill_port 3030
fi

ln -sfn "$PWD/apps/$APP/node_modules" scripts/perf-shots/node_modules

shoot() { # label side
  use_side "$2"
  start_app "$1"
  (cd "apps/$APP" && PERF_LABEL="$1" pnpm exec playwright test -c ../../scripts/perf-shots/playwright.config.ts) \
    2>&1 | tee "$LOGS/shoot-$1.log" || RC=1
  kill_port "$PORT_APP"
  grep -q EADDRINUSE "$LOGS/app-$1.log" && { echo "::error::$1 hit a busy port"; RC=1; }
  return 0
}
RC=0
shoot before1 before
shoot after after
shoot before2 before
exit "$RC"
