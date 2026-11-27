Verdict: not ready at fc3d3eddd. Fix H1 and H2 first, then M1 to M3. CI is green.

# Review: PR #1770 (LAX Auctions white-label sign-in on main) at fc3d3eddd

Base `main`. All CI checks pass. No local stack was run, so this review comes from the code and the builder's screenshots. There is no approved design page in `lax-rollout-files/ref/` for this flow. I checked it against the #1768 review and the identity boundary (docs/architecture/09).

## What holds

- Structure: the pure modules (`env`, `config`, `params`, `claims`, `redirects`) sit behind ports for session, subject, bidder, signer, sign-out and clock. The service only orchestrates and the routes only handle HTTP. The composition root mounts nothing while the flag is off. Dependencies point inward. The issuer closure imports only `@auction/identity-contracts`.
- Reuse: `signOutRequest` moved into `lib/issuer-sign-out-request.ts` and is shared with RP logout. The rate limit uses main's `clientIp` resolver. The machine call follows the deletion-eligibility probe pattern.
- #1768 parity: the unverified-email check runs before Bid is asked. The session lookup uses `disableCookieCache` with `IDENTIFY_ONLY`. Only `URL.href` values are forwarded, with tab, newline and backslash cases tested. The logout target is checked before sign-out. The mobile fallback uses `||`. The GET logout is documented. Both routes return 404 when the flag is off (tested). Logs never include the token or the secret.
- `/internal/identity` contract: machine auth comes from the shared `createIdentityMachineAuth` middleware, and the 401 case is tested. Responses are `no-store` on both sides. The answer carries only given and family name, phone, whether the phone is verified, country, and status. Email stays with Identity. Bid being down, timing out or sending a malformed answer returns a 503, never a token, and auth re-validates the answer against the schema.
- Release to main: the same seven `ATG_SSO_*` names, routes, claims, and `/auctions-sign-in` path.

## Findings

### H1: redirect loop when the issuer has no session but Bid still does
`apps/auth/src/services/white-label-sign-in/white-label-sign-in.redirects.ts:23` (`if (reason !== "sign_in")`) together with `apps/web/src/lib/auth/auctions-sign-in.ts:86` (`decideAuctionsSignInView`).
How it happens: the issuer sends a signed-out person on with no reason. The Bid page then re-decides from Bid's own session. On main, Bid's session is a separate OIDC client session, and its access token stays valid after the issuer record expires, until the next refresh or the sweep. In that window, authorise sends the person to `/auctions-sign-in`, which finds a complete profile and sends them straight back to authorise. The browser loops until it shows a "too many redirects" error. The same happens when there is a session but no subject row. This is the one reason the PR says the page "acts on instead of re-deciding", but it is never sent.
Fix: always send `reason=sign_in`. On `sign_in`, the page should start a fresh issuer sign-in (`/login?next=…` through OIDC, forcing a prompt) and never redirect straight to authorise. Add a test for "Bid session present, reason sign_in".

### H2: the token path skips the staff and organisation two-step policy (D35)
`apps/auth/src/services/white-label-sign-in/white-label-sign-in.service.ts:55-100`. The two-step gate (`infrastructure/two-factor-authorize-gate.middleware.ts`, documented as "the only implementation … every way an authorisation code is issued") runs only on `/oauth2/authorize`. A person whose policy requires two-step but who hasn't enrolled still gets a full Better Auth session from a direct sign-in POST. `/account/authorise` then signs a 30-minute platform token for them. Example: someone holding a staff password signs in and bids on LAX Auctions as that staff member without ever passing the required two-step.
Fix: add a port (for example `WhiteLabelAssurance`) backed by the same `readRequirement` and `findIdentitySession().mfaCompletedAt` as the gate. When two-step is required and not done, send the person to the gate's two-step page, returning to authorise. Add a test.

### M1: rules and reason codes are copied between packages
Copied pairs:
- `AUCTIONS_PLATFORM_TEXT_MAX` (contracts) and `AUCTIONS_SIGN_IN_TEXT_MAX` (validators).
- The name and phone patterns in `packages/identity-contracts/src/auctions-bidder-profile.ts:22-46` and `packages/validators/src/auctions-sign-in.ts:18-21`.
- `isPlatformEmail` (`service.ts:43`) and `isAuctionsSignInEmail`.
- `BidContinueReason` (auth) and `AuctionsSignInReason`, `REASONS` (web).
- `/account/authorise/` and `/auctions-sign-in` in `config.ts:4,8` and `web/lib/auth/auctions-sign-in.ts:5,8,26`.

How it fails: if Bid's rule changes and the contract doesn't, Bid answers `ready` with values auth's schema refuses. Every sign-in for those people then gets a 503 with no hint why. A renamed reason sends people down the no-reason path in H1.
Fix: put the platform limits, patterns, reason enum and both paths in `@auction/identity-contracts`. Have validators and web import them.

### M2: a missing machine setting is only found at runtime
`apps/auth/src/container/mount-white-label-sign-in.ts:44-47` and `http-auctions-bidder-reader.ts:44`. With the flag on and no `IDENTITY_MACHINE_CLIENT_*`, every sign-in returns a 503. Production requires the credentials, but other environments don't. That goes against the env fail-fast rule this PR otherwise follows.
Fix: require both credentials in `refineAtgSsoEnv` when `ATG_SSO_ENABLED`.

### M3: the 503 hides its cause, and a failed logout isn't logged
`apps/auth/src/services/white-label-sign-in/white-label-sign-in.service.ts:83` swallows the `AuctionsBidderUnavailableError.code`, and `routes/white-label-sign-in.routes.ts:51` logs `{}`. Operators can't tell `not_configured`, `timeout`, `rejected 401` and `invalid_response` apart. `routes:67` returns 502 with no log.
Fix: carry the code through `{kind:"unavailable", cause}` and log it. Log a warning on a failed logout.

### L1: the Bid route doesn't validate `:subjectId`
`apps/api/src/routes/internal-identity-auctions-bidder-profile.routes.ts:24`. A malformed id reaches the database, so it ends as a 503 and a Sentry event. Fix: validate it with zod (uuid) and return 400.

### L2: the comment says the route returns 404 when off, but it doesn't
`apps/api/src/services/interfaces/user-routes/index.ts:31-32`. `PUT /users/me/auctions-sign-in/details` is always mounted. Fix the comment, or gate the route.

### L3: Bid's reader port carries the email it must not judge
`apps/api/src/services/auctions-sign-in/auctions-sign-in.ports.ts:4` (`AuctionsBidder = AuctionsSignInProfile & …`), and the adapter copies `email` and `emailVerified`. The validators also need a `{ email: "", emailVerified: false }` placeholder (`auctions-sign-in.ts:150`).
Fix: type the port as `Omit<…, "email" | "emailVerified">` and make `resolvePhone` take only the fields it uses. `ProfileAuctionsSignInAccounts` is also built twice (`container.ts:793`, `create-user-route-services.ts:187`); build it once.

### L4: the acting-account cookie is no longer cleared on logout
The PR states this. Back-channel logout ends Bid's session but leaves `lax_acting_legal_entity_id` on `.lax.bid`. Server checks still apply, so this is housekeeping only, but it is a step back from #1768 L2. Either clear it as release does, or record the decision.

### L5: there are now four copies of the machine-call boilerplate
`http-auctions-bidder-reader.ts` sits alongside the email sender, the usage probe and the eligibility probe. Each repeats the headers, timeout and abort handling. This follows the existing pattern; a shared `IdentityMachineHttpClient` would remove the copies. It doesn't block this PR.

## Tests

- Good: the service tests cover the reject matrix, the person matrix (unverified, unusable, long email, suspended, details, Bid down), the forwarded href, hex keys and logout look-alikes. The routes test covers flag-off 404, no-store, no-referrer and the rate-limit scope. The Bid route test covers the contract shape, 401 and 503.
- Missing:
  - H1 and H2.
  - `IdentityWhiteLabelSubjects` with disabled, merged and deletion-requested accounts (only "usable" is tested).
  - `HttpAuctionsBidderReader` timeout, non-2xx and invalid-body cases.
  - A contract test that a Bid `ready` answer built from `resolveAuctionsBidderDetails` always parses with `auctionsBidderProfileSchema` (this would pin M1).

## UI (screenshots at 1440 light/dark and 375 light/dark)

- The lax kit is used throughout: `Field`, `TextInput`, the `ErrorSummary` with inline errors (the 2+ field rule), focus-managed summary links, and sentence case. The dark theme is clean.
- The phone error has no error icon, while the name errors do (`errors-1440-light`, `errors-375-light`). It comes from `PhoneNumberField` with `announceError={false}`. Align it with `Field`'s error row.
- The submit button is a plain `Button`, while the notices use `TASK_PRIMARY_BUTTON`. Use one primary treatment.
- The task chrome's back link reads "Back to gallery" on a sign-in hand-off page, and at 375 it shows as a bare chevron. This comes from the shared chrome; flag it to the owner rather than changing it here.
- The 400 and 503 pages on auth.lax.bid are unstyled text, as on release. That's acceptable.

## Design mismatches

There's no approved design page for this flow. Copy is sentence case and plain. Notice titles repeat "Sign in to LAX Auctions" while the details view uses "Complete your details", which is consistent with the task pages.
