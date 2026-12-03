# LAX Identity boundary

This is the system of record for authentication across LAX products. It
implements [D13–D18](./02-decisions.md). Code registries override prose if this
document is not updated in the same change.

## Estate and ownership

| Property | Runtime | Identity posture |
|---|---|---|
| `auth.lax.bid` | `apps/auth` | Sole OIDC issuer, credentials, Identity sessions, token and security-event signing |
| `lax.bid` | `apps/web` BFF | Confidential RP `lax-bid-web`; opaque host-only Bid session |
| `api.lax.bid` | `apps/api` | Resource server `lax-bid-api`; Bearer tokens only |
| `ws.lax.bid` | `apps/ws` | Resource server `lax-ws`; Bearer token in Socket.IO handshake |
| `lax.art` | static marketing initially | No client, resource, API token, or login session |
| `shop.lax.art` | custom Shop; reference boundary in `apps/shop-identity` | Confidential RP `lax-shop-web`; opaque host-only Shop session; resource `lax-shop-api` |
| `test-shop.lax.bid` | Shop Identity BFF on staging (`apps/shop-identity`) | Temporary staging origin while `lax.art` is unavailable; test-only contract seams in `@auction/identity-contracts`; production `shop.lax.art` URIs remain frozen until handover |

Identity (`apps/auth`, `auth_app`) owns `user`, credentials, Better Auth
`account` and `verification`, Identity `session`, MFA evidence, OAuth/OIDC
grants, refresh-token families, signing keys, RP-session registration, logout
delivery, and SSF streams. Bid (`apps/api`, `api_app`) owns
`bid_user_profile`, legal entities, roles, KYC/AML, paddles, suspensions, bids,
and payments. Shop (`shop_app`) owns `shop_user_profile` and Shop sessions.
Workers may project lifecycle data through explicitly granted tables; they do
not become owners.

No product may query Identity tables directly, import `@auction/auth/server`,
or depend on Better Auth internals. It may use OIDC/JWKS, narrow internal
Identity operations with machine credentials, `@auction/identity-contracts`,
and versioned events. A database role grant is not permission to bypass this
boundary.

## Login Status API (`Set-Login`)

Identity (`apps/auth`) emits `Set-Login: logged-in` or `Set-Login: logged-out` on session cookie transitions via `login-status.middleware.ts`. RPs use redirect-based silent SSO today; Chromium FedCM (`FEDCM_ENABLED`) is an optional enhancement. Rollout: [Silent SSO](../runbooks/silent-sso-rollout.md).

`apps/shop-identity` is a modular BFF: `index.ts` is process bootstrap only,
`create-shop-identity-app.ts` composes Hono route adapters, and callback
orchestration depends on narrow code-exchange, token-verification, profile, and
session ports. `/me` returns parseable `401 { authenticated:false }` for guests
and `403 { authenticated:false, reason:"identity_disabled" }` for disabled
profiles; transport failures and malformed responses are not session outcomes.
The BFF stores opaque sessions in PostgreSQL and therefore has no
`SESSION_SECRET` setting.

## RP/BFF flow and host-only sessions

1. The browser asks its product BFF to sign in.
2. The BFF creates state, nonce, and an S256 PKCE verifier, then redirects to
   `auth.lax.bid`.
3. The BFF exchanges the authorization code as its confidential client and
   verifies the ID token's RS256 signature, `iss`, client `aud`, expiry, nonce,
   `sub`, and `sid`.
4. Tokens remain server-side. The browser receives an opaque, Secure, HttpOnly,
   SameSite=Lax cookie with no `Domain` attribute.
5. Before calling an API, the BFF uses RFC 8693 token exchange for exactly one
   resource and forwards the resulting Bearer token.

There are no shared authentication cookies across `lax.bid`,
`auth.lax.bid`, or `shop.lax.art`. Preference or analytics cookies may use a
parent domain, but they are not credentials. The host-only cutover intentionally
logs users out once because old parent-domain sessions cannot safely be adopted.
APIs never fall back to a browser cookie or an Identity session lookup.

RFC 10017 recommends a **proxying BFF** per browser application (confidential
client, tokens server-side, host-only session cookie). Bid and Shop therefore
keep **separate deployable BFF runtimes** (`apps/web`, `apps/shop-identity`) and
share only `@auction/identity-rp` for PKCE, authorize/end-session URL
construction, token-endpoint I/O, and the `IdentityUnavailableError` /
`IdentityRejectedError` taxonomy. `@auction/identity-rp` must not be imported
from the extractable issuer closure (`apps/auth`, `packages/auth`,
`packages/identity-db`).

**Degradation contract:** issuer timeouts and 5xx during refresh or token
exchange surface `503` to the browser without destroying an existing Bid BFF
session; only issuer 4xx invalidate the session. Bid `/api/health/ready` reports
`dependencies.identity.status` as `ok` or `degraded` but keeps top-level
`status: ok` when Redis is healthy so an Identity blip does not restart the
web component.

## Exact registries

The executable registries are
`packages/identity-contracts/src/clients.ts`, `resources.ts`, and `ssf.ts`.

| Client | Kind | Redirects | Post-logout redirects | Resources | Scopes |
|---|---|---|---|---|---|
| `lax-bid-web` | confidential | `http://localhost:3000/api/auth/callback/lax-bid-web`; `https://lax.bid/api/auth/callback/lax-bid-web`; `https://test.lax.bid/api/auth/callback/lax-bid-web` | corresponding origin `/` | `lax-bid-api`, `lax-ws` | `openid profile email offline_access bid.read bid.write` |
| `lax-shop-web` | confidential | `http://localhost:3010/auth/callback`; `https://shop.lax.art/auth/callback` | corresponding origin `/` | `lax-shop-api` | `openid profile email offline_access shop.read shop.write` |
| `lax-account-web` | confidential | `http://localhost:3040/api/auth/callback`; `https://account.lax.bid/api/auth/callback`; `https://test-account.lax.bid/api/auth/callback` | corresponding origin `/` | `lax-bid-api`, `lax-shop-api` | `openid profile email offline_access phone lax.portfolio.read lax.selling.read lax.selling.write lax.alerts.read lax.alerts.write` |
| `lax-shop-admin` | confidential | `http://localhost:3030/api/auth/callback`; `https://test-shop-admin.lax.bid/api/auth/callback`; `https://admin.shop.lax.art/api/auth/callback` | corresponding origin `/` | `lax-shop-api`, `lax-bid-api` | `openid profile email offline_access shop.admin lax.staff.tools.read` |
| `ws-mobile` | public | `com.lax.bid:/oauth/callback` | none | `lax-ws` | `openid profile email offline_access bid.read` |

All interactive clients require S256 PKCE. Redirect and post-logout URIs are
separate exact allowlists with no wildcards.

| Resource id / access-token `aud` | RFC 8707 resource | Allowed product scopes |
|---|---|---|
| `lax-bid-api` | `https://api.lax.bid` | `bid.read`, `bid.write`, `lax.portfolio.read`, `lax.alerts.read`, `lax.alerts.write`, `lax.staff.tools.read` |
| `lax-ws` | `https://ws.lax.bid` | `bid.read` |
| `lax-shop-api` | `https://shop.lax.art/api` | `shop.read`, `shop.write`, `lax.portfolio.read`, `lax.selling.read`, `lax.selling.write`, `lax.alerts.read`, `lax.alerts.write` |

`lax.art` is absent because static marketing has no protected API. Resource
access tokens are RS256 JWTs with a 15-minute lifetime and exactly one audience.
The RFC 8693 endpoint accepts a client-bound subject token and rejects arbitrary
or multiple resources, unregistered client/resource combinations, scopes
outside both registries, and disabled or merged subjects.

`lax.portfolio.read` is the narrow read-only scope LAX Account exchanges for, one
resource per exchange, to list a person's own works and money. Each product accepts it on
its portfolio routes only; every other route still requires its `*.read` or `*.write` scope.
The issuer's client registry must be re-applied (`db:configure-oidc-clients`) in each
environment for the Account client to receive the new resources and scope.

`lax.staff.tools.read` lets LAX Admin ask the Bid API which staff tools the signed-in
person may open (`GET /admin/staff/my-tools`), so the staff product switcher lists only
tools that will accept them. LAX Admin exchanges the person's own session for a
`lax-bid-api` token with this scope; only the `lax-shop-admin` client may request it, and
the route answers about the caller alone. Re-apply `db:configure-oidc-clients` in each
environment for the client to receive the Bid resource and scope.

`lax.selling.read` and `lax.selling.write` let LAX Account act as the signed-in person on
their own Shop seller tools: sale limits requests, sales and payouts. Account exchanges the
person's session for a `lax-shop-api` token with these scopes; the `lax-bid-api` resource and
every other client refuse them. Shop accepts them on the seller routes only
(`/v1/me/sale-authority*`, `/v1/me/artist/*`, `/v1/me/payouts`, `/v1/me/sales`,
`/v1/me/seller-access` and the Connect status and account-session routes); every other route
still requires its `shop.*` scope. Re-apply `db:configure-oidc-clients` in each environment
for the Account client to receive the scopes.

`lax.alerts.read` and `lax.alerts.write` let LAX Account read and switch the signed-in person's
own email alerts. Account exchanges the session for a `lax-bid-api` or `lax-shop-api` token with
these scopes; every other client refuses them. Each product accepts them on its alert routes only
(Bid `/alerts/me*`, Shop `/v1/me/email-alerts*`), and the route answers about the caller alone.
Re-apply `db:configure-oidc-clients` in each environment for the Account client to receive them.

## Token classes and verifier obligations

- Identity session cookie: host-only to `auth.lax.bid`; usable only by Identity.
- Product BFF cookie: opaque local session id; host-only to that product.
- ID token: assertion to one OIDC client; never sent as an API credential.
- Refresh token: server-side, client-bound, rotating family; reuse revokes the
  family and related sessions outside the encrypted retry grace.
- Resource access token: Bearer JWT for one resource audience and namespaced
  scopes.
- Logout token: `typ=logout+jwt`, audience is the OIDC client.
- Security Event Token: `typ=secevent+jwt`, audience is the receiver resource.
- Machine credential: confidential client credentials for narrow internal
  Identity operations; never a browser credential.

The verifier contract requires RS256, normalized issuer
`https://auth.lax.bid`, exact audience, expiry/issued-at policy, token class,
and required scopes before product authorization is loaded locally by immutable
`sub`. Shared API and WS verification explicitly pins `algorithms: ["RS256"]`
in `jose`, rejects multi-resource and cross-resource audiences, and denies
missing required scopes. Bid's centralized scope policy requires `bid.read` for
protected `GET`, `HEAD`, and `OPTIONS` requests and `bid.write` for protected
mutations before capability or entity authorization runs. Public routes remain
public because the scope policy is composed only with required authentication.
The WS direct-resource and one-time BFF ticket paths both require audience
`lax-ws` and `bid.read`. Unknown `kid` triggers a JWKS refresh and failure is
deny-by-default. ID tokens are not API credentials.

The retired `lax-api` audience is denied by default. The temporary
`ALLOW_LEGACY_LAX_API_AUDIENCE=true` migration flag accepts it only while
emitting `identity_legacy_audience_accepted` telemetry; remove the flag and
compatibility branch after zero acceptances for 30 consecutive days.

Token exchange also binds the declared `subject_token_type` to the JWT `typ`
header. An access-token subject must use `at+jwt`; an ID-token or generic JWT
subject may use the OIDC-compatible absent/`JWT` type. Logout tokens, Security
Event Tokens, and other explicitly typed JWTs are rejected even when signed by
an active Identity key for the expected client audience.

OIDC advertises public subjects. `sub` is the canonical immutable Identity id.
Pairwise subjects require a new decision only when an external or independently
controlled RP needs cross-client unlinkability.

## Session and assurance claims

`sid` identifies the Identity session that authorized the RP and is stored in
the RP's local session for targeted logout. `auth_time` is the Identity session
creation time as NumericDate seconds. `acr` is:

- `urn:mace:incommon:iap:bronze` for ordinary password, passwordless, or social
  authentication;
- `urn:mace:incommon:iap:silver` only when that session completed MFA or has a
  successful recent password step-up.

MFA enrollment alone does not raise assurance. `amr` is emitted only from
evidence: `pwd` for password, and `pwd otp` after TOTP/backup-code completion.
It is omitted when the method is not reliably known.

## Two-step verification policy

Two-step verification is optional per user. A staff policy (Bid administrator) and
per-organisation policies (organisation owner) can require it; Identity evaluates
them at `/oauth2/authorize` from `identity_access_marker` (written by product
triggers, no roles) and `identity_mfa_policy`. A required session passes after
TOTP or Google/Apple sign-in; otherwise the user is sent to `/two-factor` or, if
not enrolled, `/two-factor/setup?required_by=staff|org`. `/two-factor/disable` is
refused while a policy applies. Products read and change policy only through
`/internal/identity/two-factor-policies/*`. See D35 in
[02-decisions.md](./02-decisions.md).

Per-platform staff grants from invitations (D36) reach Identity only through the same
`identity_access_marker` triggers: when Shop applies a `lax.staff_access.granted` event,
the `shop_staff_member` trigger marks the subject as staff and the staff policy applies
from the next sign-in.

LAX Account's ID token (and only Account's) carries `lax_staff_platforms`, for example
`["bid", "shop"]`. It comes from the same markers and lists the platforms where the person
has staff access, never their role, so Account can show **Your LAX access** with launch
links. It is current as of the sign-in that issued the token.

## Logout, revocation, and introspection

RP-initiated logout uses `/api/auth/oauth2/endsession` with an ID-token hint and
an exactly registered post-logout redirect. Confidential clients may use
`/api/auth/oauth2/revoke` and `/api/auth/oauth2/introspect`. Revocation can
invalidate refresh families and enqueue client-targeted logout.

Signing out of a product ends that browser's sign-in only. The ID token's `sid` may
be the browser's record or an earlier id of it (a newer sign-in in the same browser
took the older one over); the issuer ends that record, sends back-channel logout for
the record and each earlier id, and deletes only the OAuth tokens issued under them
(`oauth_access_token.sid`). The person's other browsers keep their records, tokens
and refresh. Better Auth's own end-session is never reached, because it deletes every
token of the person. Without an ID token (for example LAX Account with its session
store down) a same-site request ends the browser's record from its cookie. A refresh
is refused (`invalid_grant`) once the record behind its `sid` has ended or expired,
and the issuer sweeps expired records with the same back-channel sign-out.

Back-channel endpoints are:

- Bid: `https://lax.bid/api/auth/backchannel-logout`
- Shop: `https://shop.lax.art/api/auth/backchannel-logout`

Identity records RP sessions and durably delivers RS256 logout tokens. A
session-targeted token carries `sid`; a subject-wide token may carry `sub`.
Delivery uses four-way concurrency, a five-second timeout, eight attempts, and
exponential backoff beginning at 15 seconds and capped at one hour.

A receiver must require form content type and exactly one `logout_token`;
verify RS256, `typ=logout+jwt`, issuer, its client audience, `iat` age, `jti`,
the single back-channel event, absence of `nonce`, and at least one usable `sid`
or `sub`; atomically reserve `jti`; invalidate every matching local session; and
return success only after durable invalidation. Replays and malformed tokens are
4xx. Bid stores replay JTIs in Redis for five minutes; Shop uses
`shop_logout_token_replay`.

## SSF / CAEP / RISC

SSF is not logout. Auth exposes `/.well-known/ssf-configuration`,
`/ssf/stream`, `/ssf/status`, and `/ssf/verification`. Stream operations require
the registered confidential client's Basic authentication and an exact endpoint:

- `lax-bid-web`: `https://api.lax.bid/ssf/events`, audience `lax-bid-api`
- `lax-shop-web`: `https://shop.lax.art/api/ssf/events`, audience `lax-shop-api`

Local development endpoints are `http://localhost:3001/ssf/events` and
`http://localhost:3010/api/ssf/events`. Streams are provisioned disabled and
delivery runs only when `SSF_DELIVERY_ENABLED=true`.

Supported signals are CAEP session-revoked and credential-change; RISC
account-disabled, account-enabled, and account-purged; and the first-party
account-merged event. A verification SET is separate. Each SET has one event,
opaque `sub_id`, unique `jti`, optional transaction correlation `txn`, current
signing `kid`, and the exact receiver audience.

All Identity lifecycle changes are written transactionally to
`identity_lifecycle_outbox`. SSF maps signals directly from that outbox, while
the worker relays the same rows to `domain_events` for product projectors.
Migration `0155_ssf_reset_outbox_checkpoint` must run before deploying an Auth
build that publishes the final credential, session, and deletion events through
the outbox; it moves existing stream checkpoints to the outbox id space without
replaying historical signals.

Receivers require `application/secevent+jwt`, RS256, `typ=secevent+jwt`, issuer,
audience, known event schema, one event, `iat` no older than 300 seconds and no
more than 30 seconds in the future. JTI reservation and event application must
commit atomically. Replays, stale/future SETs, invalid signatures, and
unsupported events return 4xx. Delivery is durable with `pending`,
`delivering`, `delivered`, and `failed` states; stale claims are recovered,
retries use exponential backoff capped at one hour, and operators replay failed
rows only after the receiver is fixed.

## Availability and failure behavior

- Existing product sessions and resource-token verification do not require a
  live Identity request. A cached valid JWKS permits local verification.
- A new login, refresh, token exchange, revocation, introspection, or stream
  configuration fails closed when Identity is unavailable.
- A BFF that cannot refresh or exchange redirects to sign-in; it never forwards
  an ID token or substitutes its cookie at the API.
- A missing product profile denies protected product activity until
  reconciliation repairs the projection.
- Logout and SSF delivery failures are durable and observable. They do not block
  the Identity transaction, and neither mechanism is treated as confirmation of
  the other.
- Global disablement revokes Identity/OAuth sessions and is projected to
  products; each product must deny locally even if another receiver is down.

Better Auth post-write lifecycle hooks await durable outbox publication and
surface publication failures instead of logging and continuing. Because the
upstream adapter does not expose its state transaction to those hooks, Auth also
runs a transaction-locked reconciliation pass every minute. It reconstructs
missing registration, email-verification, profile-snapshot, and
credential-change rows from authoritative Identity state. Registration and
email-verification remain unique in the outbox; profile and credential repair
compare source `updated_at` with the newest durable event. Password-reset
session deletion and credential-event insertion share an Auth-owned transaction
before back-channel logout is dispatched. Security side effects are all
attempted and any failure remains observable to the caller and telemetry.

Production browser-facing issuer and trusted-origin URLs must use HTTPS.
Forwarded client-IP headers are ignored unless the immediate network peer is in
`AUTH_TRUSTED_PROXY_CIDRS`. On DigitalOcean App Platform, the issuer uses
`DO-Connecting-IP`; when that hop is in
`AUTH_TRUSTED_CLOUDFLARE_PROXY_CIDRS`, it accepts Cloudflare's single-value
`CF-Connecting-IP` as the original visitor. Otherwise it walks a trusted
`X-Forwarded-For` chain from right to left and rate-limits the first untrusted
address. Malformed or untrusted forwarding data falls back to the authenticated
DigitalOcean hop or direct peer. Deployments must keep both proxy CIDR sets
current from their providers and must not include client networks.

The issuer has one rate-limit authority:
`createAuthIssuerRateLimitMiddleware`, backed by shared Redis and configured by
`AUTH_RATE_LIMIT_POLICY`. It applies independent failed-attempt email and IP
buckets to sign-in and explicit all-attempt budgets to sign-up, password reset,
credential changes, phone OTP, session reads, and general Auth operations.
Better Auth's built-in limiter is disabled explicitly: its production default
counts all sign-ins in per-process memory, which both penalizes successful users
behind shared IPs and divides the effective quota across replicas.

Internal machine tokens are random, stored only by hash with a five-minute TTL,
and can be invalidated early through the authenticated `/oauth/revoke`
endpoint. Token exchange rejects empty scope sets as well as unknown,
cross-product, and duplicate scopes.

Adversarial gates cover missing and mismatched PKCE verifiers in the live
refresh-reuse probe, callback state/nonce/verifier binding and browser-session
rotation in the Bid BFF route test, forged browser origins in the Auth package,
and IP limits for both OAuth token exchange and machine token issue/revocation.
Machine credential validation always performs both constant-time comparisons
when Basic credentials are present. Failed machine authentication is also
limited per hashed client id across issue, introspection, and revocation; the
counter resets after successful authentication and fails open, with a warning,
if Redis is unavailable.

## Hosted credential chrome

OIDC `loginPage` is `${issuer}/login` on `apps/auth`. Shop and Bid **primary**
sign-in, sign-up, password reset, two-factor, magic link, and verify-pending
entry points redirect through each product BFF to the issuer; credentials are
not collected on `lax.bid` / `test.lax.bid` (RFC 9700 §2.4, RFC 10017 BFF
pattern). Sign-up entry uses OIDC `prompt=create` (Prompt Create 1.0): authorize
strips `create` for Better Auth compatibility and `/login` redirects to hosted
`/sign-up` when `prompt=create` or `hosted_chrome=sign-up` is present. Identity
credentials stay on the issuer; Bid product fields (terms, persona, invite) are
collected on the RP after first login. Primary credential endpoints
(`sign-in/*`, `sign-up/*`, reset/magic-link) accept same-origin CORS only;
`trustedOrigins` credentialed CORS for `lax.bid` remains on account-management
and session APIs. Shared
HTML and CSS live in `packages/auth/src/hosted-auth/` (`buildHostedAuthHtml`,
`HOSTED_AUTH_STYLES`, field primitives, the split-frame chrome in `chrome.ts`, and `hosted-auth/browser/`
controllers) and are served as `/hosted-auth.css`, `/hosted-auth/lax-shop-logo.svg`,
and bundled page scripts so HTML CSP can stay `style-src 'self' https://fonts.googleapis.com`
without `unsafe-inline`. Browser controllers are compiled to IIFE assets; tests
cover the TypeScript helpers those bundles import. Shop authorization requests
select a Shop theme and the issuer-owned Shop logo after validating `client_id`.
JSON/API responses keep `default-src 'none'`. Hosted pages never trust raw
`callbackURL`, `state`, nonce, or PKCE values from browser-generated links;
auxiliary navigation carries only a validated `client_id`. Session continuation
uses Better Auth’s signed `oidc_login_prompt` cookie plus a server-injected
authorize resume path. If that prompt has expired, continuation restarts at the
product `/login` (Shop BFF starts a fresh authorize). A GET to hosted `/login`
or `/sign-up` with a live session and no resumable authorize query 302s to the
same product restart URL. Turnstile is rendered only after `captcha_required`,
and submit stays disabled until a token is present. Default Shop/Bid login is
email-first; `HOSTED_AUTH_EMAIL_FIRST=false` restores a combined email/password
form. When `REQUIRE_EMAIL_VERIFICATION` is on, sign-up success and existing-
account 4xx responses both show “Check your email to continue.” The one
exception is `PASSWORD_BREACHED`: the breach check runs before any account
lookup, so sign-up and reset show it as a password field error without
revealing whether the email exists. Breach lookups fail open. Better Auth
remains the credential authority — hosted pages do not add React or client-side
schema libraries.

First-party confidential web clients (`lax-bid-web`, `lax-shop-web`) are
pre-authorized in `@auction/identity-contracts`. After login they skip the OIDC
consent screen and return the authorization code to the registered callback.
`ws-mobile` and any future third-party client keep the hosted Deny/Allow page
because their redirect URIs are not first-party HTTPS callbacks. `prompt=consent`
still forces the screen. Client secrets, exact redirect URIs, PKCE, scopes, and
the disabled flag stay in the database; Better Auth `trustedClients` is not used
for this skip because it would replace those records. A pinned
`better-auth@1.6.22` patch adds `skipConsentClientIds` so DB-backed clients can
skip consent without storing RP secrets on the issuer. The same patch returns
the authorize request's `state` on every error redirect to the client
(`login_required`, `consent_required`, ...), as OAuth 2.0 requires, so the BFF
can tie an error to the sign-in it started. Consent policy is not
stored in `oauth_application.metadata`; the typed registry is the only
authority, so live client disablement and secret rotation cannot change who is
pre-authorized.

Identity extractability forbids importing `@auction/branding`. Hosted pages
therefore copy Brand Identity literals in `hosted-auth/tokens.ts`, and vendor the
Account and product lockups, the sign-in painting and the company line
(`HOSTED_COPY.accountOperators`); branding tests fail the suite if any copy drifts.

The hosted pages wear the same split frame as LAX Account's signed-out page
(`SignInSplit` in `apps/account`): panel on the left with the Account lockup, a
theme toggle and the company footer; the gallery painting on the right from
64rem, drawn as a stylesheet background so phones never download it. The two
implementations share tokens, not code, because hosted pages are framework-free
HTML and may not import the React UI packages. LAX Account's `/` has no page of
its own: it redirects signed-out visitors to sign-in and signed-in visitors to
Home, and only renders when a sign-in callback returns `?error=`.

## Source and image portability proof

The extractable source closure is deliberately limited to `apps/auth`,
`packages/auth`, `packages/identity-contracts`, `packages/identity-db`,
`packages/observability`, and `packages/config-ts`, plus the root pnpm
manifests, frozen lockfile, `patches/`, and Node version declaration. Identity
images copy `patches/` so the pinned Better Auth consent-policy patch applies.
Product images that run a root `pnpm install` copy `patches/` as well because
the monorepo lockfile records `patchedDependencies`. Product applications,
product persistence, queues, and email implementations are outside this
closure.

Dependency-light Auth at-rest envelope, fingerprint, and transform policy lives
in `packages/identity-contracts`; SQL inventory lives in
`packages/identity-db`. The runtime adapter and monorepo maintenance runner
reuse those lower boundaries, so `packages/db` does not depend back on the
higher-level `packages/auth` package.

`pnpm ci:identity-extractability` is the fast manifest/import policy check.
`pnpm ci:identity-extraction-rehearsal` provides execution proof by:

1. copying only the approved source closure to a fresh temporary workspace;
2. excluding existing `node_modules`, build output, coverage, and Turbo caches;
3. proving a synthetic forbidden `@auction/*` dependency is rejected;
4. installing the selected closure from `pnpm-lock.yaml` with
   `--frozen-lockfile`;
5. building and typechecking the closure in dependency order; and
6. running every available Identity test suite in that isolated workspace; and
7. reinstalling production-only dependencies without optional peers and proving
   that Next.js, Sharp, Vitest, and Playwright are absent from the Auth runtime
   closure.

CI runs the fast closure check and the hermetic rehearsal together in the
`identity-portability` job. The Auth Dockerfile uses the same approved
manifests and source directories, builds without Turbo or unrelated product
manifests, and runs as the unprivileged `node` user. The Docker matrix remains
the executable image-build proof.

These gates prove source dependency and image-context portability, not physical
database separation or target-environment production readiness. They do not
replace migration application, role probes, reconciliation soak, live
OIDC/BFF/logout/SSF probes, capacity evidence, rollback rehearsal, or cutover
approval. A green portability job therefore means “code/extraction ready,” not
“production promoted.”

## Account purge in the products

When the grace period ends, Identity scrubs its own rows and publishes `user.identity_deleted`.
Each product follows that event and anonymises the personal data it holds about the person:

- Bid: the worker projector `bid_personal_data_anonymisation`, with the field list in
  `apps/worker/src/anonymisation/bid-personal-data-policy.ts`.
- Shop: the shop-api scheduler task `personal-data-anonymisation`, with the field list in
  `apps/shop-api/src/infrastructure/identity-purge/shop-personal-data-policy.ts`.

Rows that only describe the person are deleted. Rows that financial, legal or auction records point
at stay, with personal fields nulled or replaced by the stable pseudonym `Deleted user XXXX`
(`deletedUserPseudonym`). Each product records `bid.user_anonymised` or `shop.user_anonymised`
with the opaque subject id, the time and the rows changed per table, and no personal data. Every
step is a delete or a set-to-fixed-value, so a replay changes nothing further.

## Standalone repository transition

The staging extraction approved in D23 keeps the existing issuer and database
contracts while changing source authority:

- `LAX-UK/lax-identity` receives `apps/auth`, `packages/auth`,
  `packages/identity-contracts`, `packages/identity-db`,
  `packages/observability`, and `packages/config-ts` with their relevant
  history. It owns this closure only after the staging acceptance record is
  signed.
- The monorepo owns `packages/db`, the migration journal and runner, application
  role grants, OIDC client provisioning, product projectors, and staging
  deployment orchestration until a later database/package cutover.
- Identity contracts and schema are frozen during this phase. The standalone
  repository pins the compatible monorepo commit, migration-journal hash, and
  immutable migrate-image digest as a CI schema contract.
- The monorepo closure remains a frozen production fallback. An emergency
  fallback fix must use the explicit hotfix path and record how the patch was
  synchronized with the authoritative repository.

Staging uses the existing `https://test-auth.lax.bid` issuer and shared
`auth_app` role. The standalone repository may publish an image and request a
deployment, but only the monorepo orchestrator may sequence migrations, role
reconciliation, OIDC client configuration, and the App Platform deployment.
Production continues to build and run the monorepo closure.

Source transfer is prohibited until all of the following are recorded:
standalone CI including database adapters; full-history secret scan; immutable
image digest and SBOM; target-host OIDC/BFF, token, logout, SSF, rate-limit, and
origin probes; clean directory/outbox reconciliation; live role contracts; a
minimum 24-hour measured soak; and successful standalone-image and monorepo-
fallback rollback rehearsals.

## Per-product database split exit criteria

The current single cluster with role isolation is transitional. A product may
move to its own database only after all of these are true:

1. Migration `0143` compatibility triggers are removed.
2. Bid-owned legacy columns are removed from `user`, with no dual reads or
   writes and reconciliation clean through the agreed soak.
3. Bid foreign keys to Identity `user` are replaced by unconstrained immutable
   subject ids plus application-level existence/lifecycle handling.
4. Shared profile projectors and repositories are split into product-owned
   consumers with replay, dead-letter, and reconciliation procedures.
5. No product query, join, migration, or runtime role reads Identity tables.
6. Backup, deletion, merge, disablement, incident rollback, and event-lag gates
   pass in a disposable and target environment.

`apps/auth` owns its Postgres pool and exposes only the `packages/identity-db`
schema to Identity adapters. Orphan-signup compensation checks Bid profile and
external-link usage through the machine-authenticated product API with a bounded,
fail-closed request; `apps/auth` has no product database package, query, or grant.
This completes the Identity side of criterion 5. Product-side reads and joins of
Identity tables remain open until product-local projections replace them.

The first product-side cut is the worker Identity directory. Migration `0159`
creates and backfills `bid_identity_directory`, a minimal non-authoritative PII
read model with an unconstrained immutable `subject_id`. A dedicated worker
projector consumes registration, profile, email-verification, deletion-request,
merge, and deletion events; deletion hard-removes the directory row. Worker
notification, marketing, finance, and cleanup readers use this directory rather
than joining Identity `user`.

The worker owns projection writes and ordering. `identity_created_at` preserves
the issuer's subject creation time, `replicated_at` records the latest local
projection application time for freshness/lag checks, and `last_event_id`
prevents stale or duplicate events from overwriting newer state. Product readers
must `LEFT JOIN` the directory: a hard-deleted Identity subject intentionally has
no directory row, while durable bids, payments, and audit records remain.

After the directory reconciliation reports no missing, orphaned, mismatched, or
pending rows through the agreed soak, migration `0160` revokes `worker_app`
SELECT on `user`. API and shared persistence readers use the same directory for
contact, display, verification, deletion-request, and merge facts. Authoritative
MFA, phone-verification, pending email-change, and verified-email ownership reads
use the machine-authenticated Identity HTTP boundary instead of widening the
projection. Admin directory filtering is product-local; Identity-only 2FA and
activity filters are intentionally absent, while selected-user security detail is
loaded live. After the same reconciliation soak, migration `0161` revokes
`api_app` SELECT on `user`.

Code and static exit gates for migrations `0159`–`0161` are implemented. Target
environment reconciliation, soak, migration application, and live role probes
remain operational promotion evidence; they are not implied by a green source
check. `migrate-roles` preserves already-present worker/API `user` reads during
their pre-`0160`/pre-`0161` soak stages, but treats both grants as
migration-controlled and cannot recreate either after its revocation migration.
Live role probes follow the applied journal head: they expect the soak `SELECT`
until `0160`/`0161` are present, then the revoked contract. Do not promote those
migrations from acceptance; use the staged `PRODUCTION_MIGRATION_THROUGH`
operator path after directory drift is clean.

The directory does not contain credentials, MFA state, pending email-change state,
or any other security decision input; those remain authoritative Identity facts
and require a live Identity boundary when needed.

Identity maintenance is also issuer-owned: `apps/auth` performs bounded
verification cleanup and the 30-day deletion/PII scrub. No product process
writes an Identity table. Migration `0156_repair_user_pii_purge` keeps the
deletion function aligned with the Identity-only `user` schema contracted by
`0153`.

Identity email delivery depends only on the `EmailSender` port. The issuer posts
email intents to the machine-authenticated Bid internal API, which snapshots the
Identity-supplied recipient into the existing product email outbox. `apps/auth`
does not import the email or queue packages and `auth_app` has no email-pipeline
table grants. Requests use a bounded timeout and one idempotent retry; accepted
intents retain the existing outbox and BullMQ delivery guarantees.

Until every criterion passes, role isolation is a boundary but not a claim of
physical database separation.

## Deployment gates

The canonical production lineage keeps the buyer-interest migrations released
on main at `0137`–`0139` and runs Identity at `0140`–`0161`. An environment that
ran the superseded feature-branch ordering (Identity at `0137` onward) has
timestamp/hash collisions with released main and must stop for manual
reconciliation. The migration runner rejects that divergent history; it does not
attempt to infer or rewrite it.

Apply migrations `0146`, `0147`, `0148`, then `0149`. Rollback only in reverse:
`0149_rollback.sql`, `0148_rollback.sql`, `0147_rollback.sql`,
`0146_rollback.sql`. Do not enable SSF until each receiver passes verification.
Do not claim production readiness until migrations, role contracts, target-host
OIDC/BFF E2E, logout delivery, SSF verification/delivery, and reconciliation
gates have run.

For the Bid directory cutover, apply `0159` with a default
`pnpm db:migrate:prod`, deploy the projector and directory-backed readers,
reconcile and soak, apply `0160` with `PRODUCTION_MIGRATION_THROUGH=0160`,
deploy/soak all API and export readers, then apply `0161` with
`PRODUCTION_MIGRATION_THROUGH=0161`. A normal production migrate does not
apply `0160` or `0161`. Run normal role reconciliation at each release; it
preserves only a still-present migration-controlled soak grant.
Rollback is coupled in reverse: restore the `0161` grant before rolling API code
back, and restore `0160` before rolling worker readers back. Never use a
role-script rerun as a migration rollback.

See [new-platform onboarding](../runbooks/onboard-lax-platform.md),
[SSF operations](../runbooks/ssf-stream-operations.md),
[back-channel logout triage](../runbooks/backchannel-logout-triage.md), and
[identity cutover (archived)](../archive/runbooks/identity-boundary-cutover.md).

## Ecosystem account and wayfinding

Authentication boundaries above are necessary but not sufficient for a coherent LAX
relationship. Cross-product profile UI, product discovery, and header account chrome are
owned outside Identity — see [LAX ecosystem boundary](./11-lax-ecosystem-boundary.md) for
the responsibility matrix, settings classification, and `@auction/lax-ecosystem`
contracts. Identity still owns credentials and sessions; products still own roles and
domain data.

## Passkeys (planned)

WebAuthn passkeys are not implemented yet. When added, ceremonies stay on the auth
origin (`auth.lax.bid`), satisfy silver ACR alongside TOTP, and are managed from the LAX
Account portal (`apps/account`).
