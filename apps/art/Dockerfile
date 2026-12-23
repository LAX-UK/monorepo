# syntax=docker/dockerfile:1
FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@9.15.4 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json ./
COPY patches ./patches
COPY packages ./packages
COPY apps/art/package.json ./apps/art/
RUN pnpm install --frozen-lockfile

FROM deps AS builder
# Prefix for every cookie name (e.g. "lax-test-"); empty on live. Browser code needs it at build time.
ARG NEXT_PUBLIC_COOKIE_NAME_PREFIX=
ARG NEXT_PUBLIC_ART_IDENTITY_BASE_URL=https://test-art.lax.bid
# Where account links point: profile, collection and payouts live in LAX Account (build time).
ARG NEXT_PUBLIC_LAX_ACCOUNT_ORIGIN=https://test-account.lax.bid
ARG SENTRY_RELEASE=unknown
ARG SENTRY_PROJECT=
ARG NEXT_PUBLIC_SENTRY_DSN_ART=
ENV NEXT_PUBLIC_SENTRY_DSN_ART=$NEXT_PUBLIC_SENTRY_DSN_ART
ENV SENTRY_PROJECT=$SENTRY_PROJECT
ENV SENTRY_RELEASE=$SENTRY_RELEASE
ENV NEXT_PUBLIC_ART_IDENTITY_BASE_URL=$NEXT_PUBLIC_ART_IDENTITY_BASE_URL
ENV NEXT_PUBLIC_LAX_ACCOUNT_ORIGIN=$NEXT_PUBLIC_LAX_ACCOUNT_ORIGIN
ENV NEXT_PUBLIC_COOKIE_NAME_PREFIX=$NEXT_PUBLIC_COOKIE_NAME_PREFIX
ENV NEXT_TELEMETRY_DISABLED=1
COPY apps/art ./apps/art
RUN pnpm turbo run build --filter=@auction/art \
    && find apps/art/.next/static -name "*.map" -delete

FROM node:22-alpine AS runner
WORKDIR /app
ARG IMAGE_SHA=unknown
# "test" or "prod". On prod, draft privacy and cookie notices return 404 and are not linked.
ARG ART_DEPLOY_ENV=
ENV ART_DEPLOY_ENV=$ART_DEPLOY_ENV
ENV NODE_ENV=production
ENV PORT=3050
ENV HOSTNAME=0.0.0.0
ENV NEXT_TELEMETRY_DISABLED=1
ENV SENTRY_RELEASE=${IMAGE_SHA}
COPY --from=builder --chown=node:node /app/apps/art/.next/standalone ./
COPY --from=builder --chown=node:node /app/apps/art/.next/static ./apps/art/.next/static
COPY --from=builder --chown=node:node /app/apps/art/public ./apps/art/public
USER node
EXPOSE 3050
HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3050/health/live').then(async r=>{await r.text();process.exit(r.ok?0:1)}).catch(()=>process.exit(1))"
CMD ["node", "apps/art/server.js"]
