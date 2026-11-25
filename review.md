# Review: PR #1721 — token scope on optional-auth routes, unscoped issuer JWTs, websocket expiry

Reviewed head: `0f8ecb24` (`fix/auth-token-scope-and-ws-expiry`), against audit findings P2-1 and P2-4 in
`review-notes-audit-auth-account:audit.md`.

## Summary

The issuer half of P2-1 is done well: both ways the JWT plugin handed out an unscoped `lax-bid-api` JWT
over HTTP (`/token` and the `set-auth-jwt` header) are closed, and the tests go through the real issuer.
The websocket half of P2-4 is mostly correct. Sockets close at the earlier of the handshake token's
expiry and the privilege token's expiry. The ticket path falls back to the privilege token, and an
expired socket stops resolving its cached user. The web client reconnects with a fresh ticket, and the
live-bidding consumers that matter rejoin and resync.

Two things block shipping:

1. `optionalAuth` does not check scope the way `requireAuth` does. It always asks for `bid.read`, but
   `requireAuth` asks for `bid.write` on a write. The one optional-auth route that writes,
   `POST /contact-enquiries`, therefore still lets a read-only token act as the person.
2. The P2-4 server wiring has no test that fails without it. You can remove `armAuthExpiry` from the
   connection handler, or stop carrying the bearer token's `exp` onto the socket, and the ws suite
   still passes.

I ran the DB-backed API integration suites that the PR description says were skipped: all 790 API
test files pass against real Postgres. Static guards, typecheck and lint pass.

## Findings

### 1. `optionalAuth` ignores the method: a read-only token still acts as the person on a write

- **Where:** `apps/api/src/middleware/optional-auth.ts:27`, used by `POST /contact-enquiries` (`apps/api/src/routes/marketing-enquiries.ts:25-30`).
- **What:** `requireAuth` uses `requiredBidScope(c.req.method)` (`require-auth.ts:40-44`), so a POST needs
  `bid.write`. `optionalAuth` hard-codes `"bid.read"`. Every other optional-auth route is a GET, so they
  are fine. `POST /contact-enquiries` is a write that acts as the person: with a viewer, the submission
  files the enquiry under their account and organisation (`legalEntityId`), and attaches their own uploads
  (`enquiry-submission.service.ts:44-62`).
- **Failure scenario:** a `lax-bid-api` token that carries `bid.read` and not `bid.write` submits an
  enquiry as the signed-in person, attached to their account. `requireAuth` would refuse that token with
  `403 insufficient_scope`. Such tokens are real: the ws-ticket route exchanges a `bid.read`-only
  `lax-bid-api` token and hands it to the ws gateway as the socket's privilege token
  (`apps/web/src/app/api/auth/ws-ticket/route.ts:43-47,75`). I confirmed this locally with a throwaway
  test: a POST through `createOptionalAuth` with scopes `["bid.read"]` sets `userId`.
- **Fix:** use the same policy as `requireAuth`:
  `if (user && hasBidScope(user.scopes ?? [], requiredBidScope(c.req.method)))`. Then:
  - Add a POST case to `optional-auth.test.ts`: `bid.read` only is served anonymously, and
    `bid.read bid.write` acts as the person.
  - Give the signed-in fixture in `marketing-enquiries.routes.test.ts:203` the scope `bid.write`, not
    `bid.read`.
  - Update the doc comment.

  The web contact dispatcher already sends a `bid.read bid.write` token
  (`apps/web/src/lib/data/http/server-request-headers.ts:61`), so signed-in enquiries keep working.

### 2. The P2-4 server wiring has no test that fails without it

- **Where:** `apps/ws/src/index.ts:177` (`armAuthExpiry(socket)`) and `apps/ws/src/index.ts:143` with
  `apps/ws/src/resource-authenticator.ts:29-31` (the bearer token's `exp` carried onto the socket).
- **What:** `auth-expiry.test.ts` tests the helper on a fake socket, and
  `socket-handler-registry.test.ts` sets `authExpiresAt` by hand. Nothing tests the handshake and
  connection path. I restored `index.ts` and `resource-authenticator.ts` to `origin/main` and the
  whole ws suite still passed (39/39). In other words, the code that makes sockets actually close at
  expiry, which is the core of P2-4, can regress silently.
- **Failure scenario:** a later refactor of the connection handler drops the `armAuthExpiry` call, or
  stops passing `expiresAtMs`. Bearer sockets then fall back to the 15-minute bound, or never close. CI
  stays green.
- **Fix:**
  - In `resource-authenticator.test.ts`, assert that `verifyWsResourceToken` returns `expiresAtMs`
    equal to `exp * 1000`.
  - Move the handshake and connection steps from `index.ts` into a testable function, for example
    `authenticateHandshake(socket, deps)` plus an `onConnection` that calls `armAuthExpiry`, in the same
    style as `consumeSocketTicket`/`registerSocketHandlers`. Then test them: a bearer socket gets
    `authExpiresAt` from its token and is disconnected when it passes, and a ticket socket closes at its
    privilege token's `exp`.
  - Alternatively, write a small in-process Socket.IO server/client test that covers the same cases.

## Nits

- **Reconnect gap.** `apps/web/src/lib/socket-connection.ts:26-29`: every signed-in tab now does a
  forced reconnect at least every 15 minutes. That includes clerk and saleroom staff during a live sale,
  and the ticket path closes at the BFF-cached token's expiry, which can be as little as 30 seconds after
  the ticket. The main live-bidding consumers rejoin and resync on `connect`:
  `socket-adapter.ts` `onReconnect` → `lot-bid-history-provider` `refreshFromServer`,
  `use-staff-saleroom-live` `resyncFromServer`, and `use-display-socket` `hydrate`. Bids are placed over
  HTTP, so no bid is lost. Some consumers only rejoin, so an event in the gap (usually under a second)
  is missed until the next one:
  - `useLiveLotBid` (home hang label)
  - `useUserNotifications` (toasts)
  - `useClerkLotLiveBidState`'s leader and bid count (the price comes back through the saleroom resync)

  To remove the gap, re-authenticate in place instead of closing: the server warns shortly before
  expiry, the client sends a fresh ticket on the open socket, and the server swaps
  `ticketUser`/`privilegeToken`/`authExpiresAt`, closing only if no fresh ticket arrives in time.
  Otherwise, add a resync on reconnect to those hooks.
- **Clock skew.** If the ws host's clock runs more than about 30 seconds (the BFF `EXPIRY_SKEW_MS`) ahead
  of the BFF's, a socket can close at once on every reconnect while the BFF keeps reusing the same cached
  token, which gives a reconnect loop every 250 ms. Consider closing a few seconds after `exp`, or backing
  off on repeated server closes.
- **Clock sync.** After a server close the client reconnects with `socket.connect()`, not the Manager's
  own reconnection, so `socket.io.on("reconnect")` does not fire and
  `browserClockSync().notifyReconnected()` (`socket-health-adapter.ts:21`) is skipped on these reconnects.
- **Unused event.** `auth_expired` is emitted, but no client in this repo listens for it. The web client
  keys off the `io server disconnect` reason. Document it as the contract for the bearer (`ws-mobile`)
  clients, or drop it.
- **Deferred check.** `typ: at+jwt` enforcement is still deferred, as the PR states. Tokens minted
  through `/token` before the deploy stay valid until they expire (at most 15 minutes), which is
  acceptable. Track the `typ` check as a follow-up.

## Checked and correct

- **Every `optionalAuth` mount goes through `createOptionalAuth`:** sales list and detail, lots
  catalogue, count and detail (bids, bid-history, watch-count, documents), artists search and by-slug,
  press coverage and day-media, and `POST /contact-enquiries`. No other API route reads a bearer as an
  optional identity. `pending-deletion-guard` only denies, so it fails closed.
- **Narrow tokens on GET routes are served anonymously, never as the user.** Expired or rotated-key
  bearers still get the replaceable 401, and anonymous visitors are unchanged. All public routes kept
  their behaviour in the full API suite.
- **The issuer's HTTP minting paths are closed.** better-auth 1.6.22's jwt plugin exposes `/token` and
  the `set-auth-jwt` after-hook over HTTP. `signJWT` and `verifyJWT` are `serverOnly`. Nothing in the
  repo calls `/api/auth/token`, `getToken` or `signJWT` outside one integration test, and `/token` is an
  exact disabled path, so `/oauth2/token` is unaffected (the auth app suite passes, 1903 tests).
- **Websocket handshake and expiry:**
  - The handshake already requires `bid.read` for both the ticket and bearer paths.
  - Bearer sockets record the verified `exp`. Ticket sockets use the privilege token's `exp`, with a
    15-minute bound when it can't be read.
  - Anonymous and display-token sockets are untouched.
  - The timer re-arms for waits over 2^31 ms and is cleared on disconnect.
  - `resolveSessionUser` returns null once expired, so `resolveCurrentCapability` never calls the API
    with a stale privilege token.
- **Revocation:** the server close is the same path as revocation (`disconnectRevokedSockets`). After
  a revoked session the client reconnects, the ticket request gets 401, and the client comes back
  anonymous, as intended.
- **Web reconnect:** `keepRooms` replays `joinUser` and `joinSaleroom` on `connect`. Lot and display
  joins re-emit in their own `connect` handlers. The `auth` callback fetches a fresh ticket on each
  `connect()`.
- **Tests fail without each fix.** With each source change reverted locally (not pushed):
  - `optional-auth.ts` → 4 failures in `optional-auth.test.ts`.
  - `contracts.ts` `/token` → 1 failure in `link-endpoints-closed.test.ts`.
  - `jwt-oidc.ts` header → 1 failure.
  - `socket-connection.ts` → 1 failure.
  - `socket-handler-registry.ts` → 1 failure.

  The exception is the ws wiring (Finding 2).
- **Fixture change:** `marketing-enquiries.routes.test.ts` is justified. It needs `bid.write` once
  Finding 1 is fixed.

## Commands run

All commands were run on the PR head, in a separate worktree, against a local Postgres 16 and Redis 7
(`DATABASE_URL`/`MIGRATION_TEST_DATABASE_URL`/`DATABASE_URL_OWNER`/`DATABASE_URL_SHOP` set as in
`ci.yml`).

- `pnpm install --frozen-lockfile`
- `pnpm turbo run build --filter=@auction/db...`
- `pnpm --filter @auction/db db:migrate`
- `pnpm --filter @auction/db db:roles`
- `pnpm turbo run build --filter=@auction/api^... --filter=@auction/ws^... --filter=@auction/auth-app^... --filter=@auction/web^...`
- `pnpm exec biome check .` — pass
- Every static guard in `ci:verify`, all pass:
  - `pnpm lint:ui-guardrails`, `lint:client-boundary`, `lint:admin-capability-drift`, `lint:deps`,
    `lint:layers`, `lint:web-guardrails`, `lint:web-hop-links`, `lint:lib-admin-boundaries`,
    `lint:staff-legacy-shell`, `lint:bid-public-kit`, `lint:web-barrel-imports`, `lint:datetime`,
    `lint:staff-route-composition`, `lint:staff-list-template`, `lint:z-schema-transform`,
    `lint:e2e-portfolio`, `lint:e2e-tags`, `lint:test-mocks`, `lint:client-copy`, `lint:brand-name`,
    `lint:legal-names`, `lint:seller-commission`, `lint:compositor`, `lint:route-js-budget`
  - `node scripts/lint-queue-registry.mjs`
  - `pnpm ci:shop-architecture`, `ci:seo-migration`, `ci:docker-patches`, `ci:identity-boundary`,
    `ci:identity-extractability`, `ci:identity-exit-criteria`
  - `node scripts/ci/verify-migration-pairs.mjs`
- `pnpm turbo run typecheck lint --filter=@auction/api --filter=@auction/ws --filter=@auction/auth-app --filter=@auction/auth --filter=@auction/web` — 43/43 pass
- Test suites:
  - `apps/api`: `vitest run --maxWorkers=2` with the DB — 790 files / 8100 tests pass, none skipped;
    the 75 `*.integration.test.ts` files ran.
  - `apps/ws`: `vitest run --maxWorkers=2` — 6 files / 39 tests pass.
  - `apps/auth`: `vitest run --maxWorkers=2` — 167 files / 1903 tests pass.
  - `packages/auth`: `vitest run --maxWorkers=2` — 66 files / 707 tests pass.
  - `apps/web`: `vitest run --maxWorkers=2 src/lib/socket-connection.test.ts src/lib/socket-rooms.test.ts src/lib/realtime src/hooks src/features/saleroom` — 56 files / 256 tests pass.
- Revert checks: `git checkout origin/main -- <file>` for each fixed source file, then the matching
  test file. Results are listed under "Checked and correct" above. Every file was restored afterwards.
- Throwaway test for Finding 1: a POST through `createOptionalAuth` with scopes `["bid.read"]` sets
  `userId`. Deleted afterwards.

Verdict: FIX FIRST

## Fixes after review

All fixes are in `bbd9938e2` on `fix/auth-token-scope-and-ws-expiry` (after merging `origin/main`, `d65b9b366`).

### Finding 1: `optionalAuth` ignores the method — fixed as proposed
- `optional-auth.ts` now requires `requiredBidScope(c.req.method)`, the same policy as `requireAuth`. Doc comment updated.
- Tests: `optional-auth.test.ts` gains a POST route. `bid.read`-only, no scope and portfolio-only tokens are served anonymously; `bid.read bid.write` acts as the person. The signed-in fixture in `marketing-enquiries.routes.test.ts` now carries `bid.write`.
- Evidence: with `optional-auth.ts` reverted, `optional-auth.test.ts` fails (the `bid.read`-only POST case, 1 failed / 13 passed). With the fix, all pass.

### Finding 2: P2-4 server wiring untested — fixed as proposed
- The handshake and connection steps moved from `index.ts` into `apps/ws/src/handshake.ts` (`authenticateHandshake`, `onSocketConnection`); `index.ts` just calls them.
- Tests: `handshake.test.ts` covers a bearer socket recording its token `exp` as `authExpiresAt`, refusal of bad bearer and mismatched privilege tokens, an invalid ticket, a bearer socket disconnected at expiry, a ticket socket closed at its privilege token's `exp`, and an anonymous socket left open. `resource-authenticator.test.ts` asserts `expiresAtMs` is `exp * 1000` for both audiences.
- Evidence: removing `armAuthExpiry` from `onSocketConnection` gives 2 failures in `handshake.test.ts`. Restoring `resource-authenticator.ts` to `origin/main` gives 1 failure in its test.

### Nits
- **Clock skew:** fixed. The client backs off exponentially (250 ms doubling, capped at 30 s) when the server closes a socket within 5 s of connecting, and resets after a longer-lived connection. I chose client backoff over closing after `exp`, because that would keep accepting an expired credential. Test in `socket-connection.test.ts` fails without it.
- **Clock sync:** fixed. `socket-health-adapter.ts` calls `notifyReconnected()` when the socket reconnects after an `io server disconnect`. Test in `socket-health-adapter.test.ts` fails without it.
- **Unused event:** documented in `auth-expiry.ts` as the contract for bearer (`ws-mobile`) clients; the web client keys off the disconnect reason.
- **Reconnect gap:** not changed. In-place re-authentication is a protocol change and too large for this PR, and the main live-bidding consumers already resync. Left as a follow-up (in-place re-auth, or resync on reconnect for `useLiveLotBid`, `useUserNotifications` and the clerk leader and bid count).
- **Deferred `typ: at+jwt` check:** not changed, still a tracked follow-up as the PR states.

### Verification (against local Postgres 16 and Redis 7, `--maxWorkers=2`)
- `tsc` and lint via turbo for api, ws, auth-app, auth and web: 43/43 pass. `biome check .` pass.
- Every static guard in `ci:verify`, including `lint:e2e-tags` and `lint:legal-names`: pass.
- `apps/api`: 795 files / 8164 tests pass (integration suites included, DB-backed, none skipped).
- `apps/ws`: 7 files / 46 tests. `apps/auth`: 167 files / 1903 tests. `apps/web` socket, realtime, hooks and saleroom: 56 files / 258 tests. All pass.

## Final recheck

Rechecked head `bbd9938e` on `fix/auth-token-scope-and-ws-expiry`. Scope: Findings 1 and 2 and the
nits the fixer says it fixed (clock skew, clock sync, unused event). Nothing else was re-reviewed.

### Finding 1: `optionalAuth` method scope — fixed
- `optional-auth.ts` now calls `hasBidScope(user.scopes ?? [], requiredBidScope(c.req.method))`, the same
  policy as `requireAuth`. GET routes still need `bid.read`. A write now needs `bid.write`, so a
  read-only token on `POST /contact-enquiries` is served anonymously. The doc comment matches.
- `optional-auth.test.ts` adds a POST route. `bid.read`-only, no-scope and portfolio-only tokens get
  `userId: null`, and `bid.read bid.write` gets the person. The signed-in fixture in
  `marketing-enquiries.routes.test.ts` now carries `bid.write`.
- Revert check: with `optional-auth.ts` at `bbd9938e^`, 1 test fails (the `bid.read`-only POST case),
  34 pass across the two files.

### Finding 2: P2-4 server wiring untested — fixed
- `apps/ws/src/handshake.ts` (`authenticateHandshake`, `onSocketConnection`) is the old `index.ts` logic,
  moved as it was: the same refusals in the same order, `authExpiresAt` from the verified `exp`, and the
  privilege-token subject/sid match. `index.ts` now only calls the two functions, and still calls
  `onSocketConnection` on `connection`.
- Revert checks:
  - `armAuthExpiry(socket)` removed from `onSocketConnection`: 2 failures in `handshake.test.ts` (the
    bearer socket is not closed at expiry, and the ticket socket is not closed at its privilege token's `exp`).
  - `socket.data.authExpiresAt = principal.expiresAtMs` removed from the handshake: 1 failure in
    `handshake.test.ts`.
  - `resource-authenticator.ts` restored to `origin/main`: 1 failure in `resource-authenticator.test.ts`.
- Non-blocking: the `resource-authenticator` test checks that `expiresAtMs` is a whole second within
  the token's 5-minute lifetime, not that it equals `exp * 1000` exactly. That is enough to catch the
  regression.

### Nits the fixer handled
- **Clock skew:** fixed. When the server closes within 5 s of connecting, the reconnect delay goes
  250 → 500 → 1000 ms and doubles up to a 30 s cap. It resets after a longer-lived connection. Reverting
  `socket-connection.ts` gives 1 failure in `socket-connection.test.ts`.
- **Clock sync:** fixed. After an `io server disconnect`, the next `connect` calls `notifyReconnected()`.
  Transport-close reconnects do not, because the Manager's `reconnect` event already handles those.
  Reverting `socket-health-adapter.ts` gives 1 failure in `socket-health-adapter.test.ts`.
- **Unused event:** documented in `auth-expiry.ts` as the bearer-client contract. Doc-only, nothing to test.
- The reconnect gap and the `typ: at+jwt` check are left as stated follow-ups. Not rechecked.

### Regression run (`--maxWorkers=2`, on the PR head)
- `apps/ws`: full suite, 7 files / 46 tests pass.
- `apps/api`: `src/middleware` + `marketing-enquiries` routes, 27 files / 220 tests pass.
- `apps/web`: socket-connection, socket-rooms, realtime, hooks and saleroom, 56 files / 258 tests pass.
- `turbo typecheck lint` for api, ws and web: 39/39 pass. `biome check` on the touched dirs: clean.
- Every reverted file was restored afterwards. The PR branch was not modified.

Verdict: SHIP
