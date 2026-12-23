# syntax=docker/dockerfile:1
FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@9.15.4 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json ./
COPY patches ./patches
COPY packages ./packages
COPY apps/shop/package.json ./apps/shop/
RUN pnpm install --frozen-lockfile

FROM deps AS builder
# Prefix for every cookie name (e.g. "lax-test-"); empty on live. Browser code needs it at build time.
ARG NEXT_PUBLIC_COOKIE_NAME_PREFIX=
ARG NEXT_PUBLIC_SHOP_IDENTITY_BASE_URL=https://test-shop.lax.bid
# Where "LAX Account settings" and the retired account tabs point (read at build time).
ARG NEXT_PUBLIC_LAX_ACCOUNT_ORIGIN=https://test-account.lax.bid
ARG SENTRY_RELEASE=unknown
ARG SENTRY_PROJECT=
ARG NEXT_PUBLIC_SENTRY_DSN_SHOP=
ENV NEXT_PUBLIC_SENTRY_DSN_SHOP=$NEXT_PUBLIC_SENTRY_DSN_SHOP
ENV SENTRY_PROJECT=$SENTRY_PROJECT
ENV SENTRY_RELEASE=$SENTRY_RELEASE
ENV NEXT_PUBLIC_SHOP_IDENTITY_BASE_URL=$NEXT_PUBLIC_SHOP_IDENTITY_BASE_URL
ENV NEXT_PUBLIC_LAX_ACCOUNT_ORIGIN=$NEXT_PUBLIC_LAX_ACCOUNT_ORIGIN
ENV NEXT_PUBLIC_COOKIE_NAME_PREFIX=$NEXT_PUBLIC_COOKIE_NAME_PREFIX
ENV NEXT_TELEMETRY_DISABLED=1
COPY apps/shop ./apps/shop
RUN pnpm turbo run build --filter=@auction/shop \
    && find apps/shop/.next/static -name "*.map" -delete
# sharp's native addon loads libvips through its library path, not through `require`, so the
# standalone trace keeps the addon and leaves libvips out. Copy libvips to where the addon looks
# for it (beside it in pnpm's store), and stop the build if it is still missing.
RUN set -e; \
  found=0; \
  for dir in node_modules/.pnpm/@img+sharp-linux*/node_modules/@img/sharp-libvips-linux*; do \
    [ -d "$dir/lib" ] || continue; \
    rm -rf "apps/shop/.next/standalone/$dir"; \
    mkdir -p "apps/shop/.next/standalone/$dir"; \
    cp -RL "$dir/." "apps/shop/.next/standalone/$dir/"; \
    found=1; \
  done; \
  [ "$found" = 1 ] && ls apps/shop/.next/standalone/node_modules/.pnpm/@img+sharp-linux*/node_modules/@img/sharp-libvips-linux*/lib/libvips-cpp.so* >/dev/null

FROM node:22-alpine AS runner
WORKDIR /app
ARG IMAGE_SHA=unknown
# "test" or "prod". On prod, draft Shop policy pages return 404 and are not linked.
ARG SHOP_DEPLOY_ENV=
ENV SHOP_DEPLOY_ENV=$SHOP_DEPLOY_ENV
ENV NODE_ENV=production
ENV PORT=3020
ENV HOSTNAME=0.0.0.0
ENV NEXT_TELEMETRY_DISABLED=1
ENV SENTRY_RELEASE=${IMAGE_SHA}
COPY --from=builder --chown=node:node /app/apps/shop/.next/standalone ./
COPY --from=builder --chown=node:node /app/apps/shop/.next/static ./apps/shop/.next/static
COPY --from=builder --chown=node:node /app/apps/shop/public ./apps/shop/public
USER node
EXPOSE 3020
HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3020/health/live').then(async r=>{await r.text();process.exit(r.ok?0:1)}).catch(()=>process.exit(1))"
CMD ["node", "apps/shop/server.js"]
