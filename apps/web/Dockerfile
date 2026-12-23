# syntax=docker/dockerfile:1
FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@9.15.4 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json ./
COPY patches ./patches
COPY packages ./packages
COPY apps/api/package.json ./apps/api/
COPY apps/ws/package.json ./apps/ws/
COPY apps/web/package.json ./apps/web/
RUN pnpm install --frozen-lockfile

FROM deps AS builder
# Prefix for every cookie name (e.g. "lax-test-"); empty on live. Browser code needs it at build time.
ARG NEXT_PUBLIC_COOKIE_NAME_PREFIX=
ARG NEXT_PUBLIC_API_URL=http://127.0.0.1:3001
ARG NEXT_PUBLIC_AUTH_URL=http://127.0.0.1:3003
ARG NEXT_PUBLIC_WS_URL=http://127.0.0.1:3002
ARG NEXT_PUBLIC_SETTLEMENTS_EMAIL=
ARG NEXT_PUBLIC_SETTLEMENTS_PHONE=
ARG NEXT_PUBLIC_ENGLISH_ONLY_AUCTIONS=true
ARG NEXT_PUBLIC_GTM_ID=
ARG NEXT_PUBLIC_GA4_MEASUREMENT_ID=
ARG NEXT_PUBLIC_MARKETING_ATTRIBUTION_ENABLED=false
ARG NEXT_PUBLIC_MARKETING_TAGS=false
ARG NEXT_PUBLIC_COOKIE_DOMAIN=
ARG NEXT_PUBLIC_TURNSTILE_SITE_KEY=
ARG NEXT_PUBLIC_MEDIA_BASE_URL=
ARG NEXT_PUBLIC_SENTRY_DSN_WEB=
# Public site origin — critical: drives canonical URLs, sitemap, robots and the
# production indexing gate. Must be passed for prebuilt images or the build
# bakes a non-production origin (noindex / wrong canonical).
ARG NEXT_PUBLIC_WEB_ORIGIN=http://127.0.0.1:3000
# Where Bid sends people for profile, security and addresses (LAX Account). Unset falls back to
# the production portal, so every non-production image must set it.
ARG NEXT_PUBLIC_LAX_ACCOUNT_ORIGIN=
ARG NEXT_PUBLIC_CSP_REPORT_URI=
# Set to "false" for non-production images to keep them out of search indexes.
ARG NEXT_PUBLIC_ALLOW_INDEXING=
ARG CSP_ENFORCE=
ARG SENTRY_RELEASE=
ARG SENTRY_PROJECT=
# "1" only in the test image: builds the staff kit page (see packages/observability/src/next-staff-kit.ts).
ARG LAX_STAFF_KIT_PAGES=
# Build-only: heap for next build + Sentry source maps (not persisted to runner). The webpack
# compile alone peaks near 4.4 GB of V8 heap (231 routes), so a 4 GB limit leaves no margin and fails
# on the CI image; 6 GB leaves headroom and fits a 16 GB hosted runner.
ARG NODE_OPTIONS=--max-old-space-size=6144
ARG TURBO_CONCURRENCY=1
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_AUTH_URL=$NEXT_PUBLIC_AUTH_URL
ENV NEXT_PUBLIC_WS_URL=$NEXT_PUBLIC_WS_URL
ENV NEXT_PUBLIC_SETTLEMENTS_EMAIL=$NEXT_PUBLIC_SETTLEMENTS_EMAIL
ENV NEXT_PUBLIC_SETTLEMENTS_PHONE=$NEXT_PUBLIC_SETTLEMENTS_PHONE
ENV NEXT_PUBLIC_ENGLISH_ONLY_AUCTIONS=$NEXT_PUBLIC_ENGLISH_ONLY_AUCTIONS
ENV NEXT_PUBLIC_GTM_ID=$NEXT_PUBLIC_GTM_ID
ENV NEXT_PUBLIC_GA4_MEASUREMENT_ID=$NEXT_PUBLIC_GA4_MEASUREMENT_ID
ENV NEXT_PUBLIC_MARKETING_ATTRIBUTION_ENABLED=$NEXT_PUBLIC_MARKETING_ATTRIBUTION_ENABLED
ENV NEXT_PUBLIC_MARKETING_TAGS=$NEXT_PUBLIC_MARKETING_TAGS
ENV NEXT_PUBLIC_COOKIE_DOMAIN=$NEXT_PUBLIC_COOKIE_DOMAIN
ENV NEXT_PUBLIC_TURNSTILE_SITE_KEY=$NEXT_PUBLIC_TURNSTILE_SITE_KEY
ENV NEXT_PUBLIC_MEDIA_BASE_URL=$NEXT_PUBLIC_MEDIA_BASE_URL
ENV NEXT_PUBLIC_SENTRY_DSN_WEB=$NEXT_PUBLIC_SENTRY_DSN_WEB
ENV NEXT_PUBLIC_WEB_ORIGIN=$NEXT_PUBLIC_WEB_ORIGIN
ENV NEXT_PUBLIC_LAX_ACCOUNT_ORIGIN=$NEXT_PUBLIC_LAX_ACCOUNT_ORIGIN
ENV NEXT_PUBLIC_CSP_REPORT_URI=$NEXT_PUBLIC_CSP_REPORT_URI
ENV NEXT_PUBLIC_ALLOW_INDEXING=$NEXT_PUBLIC_ALLOW_INDEXING
ENV NEXT_PUBLIC_COOKIE_NAME_PREFIX=$NEXT_PUBLIC_COOKIE_NAME_PREFIX
ENV CSP_ENFORCE=$CSP_ENFORCE
ENV LAX_STAFF_KIT_PAGES=$LAX_STAFF_KIT_PAGES
ENV SENTRY_RELEASE=$SENTRY_RELEASE
ENV SENTRY_PROJECT=$SENTRY_PROJECT
ENV NEXT_TELEMETRY_DISABLED=1
COPY scripts/ci/require-node-version.mjs ./scripts/ci/require-node-version.mjs
# Typechecked with the browser checks, which sign out through it.
COPY scripts/ci/e2e-sign-out.mjs scripts/ci/e2e-sign-out.d.mts ./scripts/ci/
COPY scripts/vitest ./scripts/vitest
COPY .nvmrc ./.nvmrc
COPY scripts/docker/install-sharp-runtime.sh ./scripts/docker/install-sharp-runtime.sh
COPY apps/api ./apps/api
COPY apps/web ./apps/web
# SENTRY_AUTH_TOKEN via BuildKit secret — never baked into image layers or cache.
RUN --mount=type=secret,id=sentry_auth_token \
    --mount=type=cache,target=/app/apps/web/.next/cache \
    sh -c 'set -e; if [ -f /run/secrets/sentry_auth_token ] && [ -s /run/secrets/sentry_auth_token ]; then export SENTRY_AUTH_TOKEN="$(cat /run/secrets/sentry_auth_token)"; fi; export NODE_OPTIONS="${NODE_OPTIONS}" TURBO_CONCURRENCY="${TURBO_CONCURRENCY}"; pnpm turbo run build --filter=@auction/web; find apps/web/.next/static -name "*.map" -delete'
# The standalone trace leaves out sharp's musl addon and libvips, so OG JPEG cards would fall back to
# PNG. Copy the lockfile-pinned sharp into the output and fail the build if it cannot load.
RUN sh scripts/docker/install-sharp-runtime.sh apps/web

FROM node:22-alpine AS runner
WORKDIR /app
ARG IMAGE_SHA=unknown
ARG NODE_RUNTIME_HEAP_MB=384
ENV NODE_ENV=production
ENV SENTRY_RELEASE=${IMAGE_SHA}
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=builder --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=builder --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder --chown=node:node /app/apps/web/public ./apps/web/public
RUN printf '%s\n' '#!/bin/sh' "exec node --max-old-space-size=${NODE_RUNTIME_HEAP_MB} apps/web/server.js" > /app/docker-entrypoint.sh \
  && chmod +x /app/docker-entrypoint.sh \
  && chown node:node /app/docker-entrypoint.sh
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(async r=>{await r.text();process.exit(r.ok?0:1)}).catch(()=>process.exit(1))"
CMD ["/app/docker-entrypoint.sh"]
