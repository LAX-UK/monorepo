Verdict: FIX FIRST

# Review of #1742: first reads after sign-in, and the lot bid panel

Reviewed at the PR head. CI is green.

## Root cause: the PR's cause does not cover existing people

`listMyMemberships` provisions only when `memberships.length === 0`
(apps/api/src/services/identity/identity-legal-entity-http-application.service.ts:54-56). Robert
(user1) and Victoria (estate-owner) already had memberships, so the first read returns them and
the provisioning race never runs. The API change and the 503 retry cannot be what fixed the
observed 503s. Something else made `listMine` fail.

### What turns into `AccountsUnavailableError` (and so menu-context 503 `accounts_unavailable`)

All failures go through `HttpAccountDirectory.fetchAccounts` and then `requireActingContext`
(acting-context.server.ts:155):

| Upstream result | Reason | Retried |
| --- | --- | --- |
| Any non-2xx except 429/503: **401, 403, 404, 500, 502** | `server_error` (http-account-directory.ts:130) | no |
| 200 with an empty list or a body that fails to parse | `server_error` (:135) | no |
| 429 twice | `rate_limited` (:147) | once |
| 503 twice | `server_error` | once (new) |
| Fetch aborted after 5 s | `timeout` | no |
| Network error | `network` | no |
| `chooseActingAccount` returns null (empty list) | `server_error` (acting-context-resolver.ts:85) | no |

### Likely causes for an existing person right after sign-in (all fit the code; none proven)

1. **Cold resource token, then an anonymous request, then 401, reported as `server_error`.**
   `withBidApiBearer` swallows any token-exchange failure and sends the request with no Bearer
   (server-request-headers.ts:67). The API answers 401 `session_required`, and the directory
   reports that as an outage. Right after sign-in the session holds no Bid resource token yet, so
   the first wave of requests exchanges one. The layout, menu-context, RSC prefetches, and the
   submissions and attention reads that `loadAccountMenuContext` starts all queue on the Redis
   refresh lock. That lock polls every 50 ms and waits up to 30 s. An issuer hiccup, a
   `BidBffSessionRequiredError` while the session is not yet `authenticated`, or a lock timeout
   all become a 401 from the API.
2. **The 5 s timeout includes token exchange.** `AbortSignal.timeout` is created in `fetchOnce`
   (http-account-directory.ts:155) before `authedServerFetch` builds its headers, and building the
   headers is where the exchange waits on the lock. A slow first exchange aborts the API call
   before it is sent, and the result is `timeout`.
3. **The in-flight request shares its failure.** `AccountsCache.getOrLoad` gives a failed pending
   result to every concurrent reader (accounts-cache.ts:49) and does not keep the failure. One
   bad first read therefore fails the whole prefetch burst at once, which matches the "12 in a
   row" burst. The next burst retries.
4. **A stale acting cookie disables the cache.** The org choice survives sign-out, which is a
   separate bug. When the browser's cookie names an account the new person does not have,
   `mustInclude` never matches (accounts-cache.ts:44 and :49). Every request then bypasses both
   the 10 s cache and in-flight sharing and calls the API again. This does not cause a 503 by
   itself, but it multiplies the calls that cause 1 to 3 until a restore hop rewrites the cookie.
   It also matters when another user signs in on the same browser.
5. The per-session budget for `/legal-entities/me` is 600 a minute, so rate limiting is
   unlikely. A request with no Bearer falls into the per-IP bucket of 120 a minute, but it gets
   a 401 first.

### What is needed to confirm the cause

- Log failed account reads from `fetchAccounts` and `fetchOnce`, never the token or body. Each
  log line should carry the reason, the upstream status and `code`, whether a Bearer was sent,
  the time spent building headers against the time spent fetching, and whether `mustInclude`
  missed.
- In `withBidApiBearer`, log the swallowed error class (`BidBffSessionRequiredError`,
  `BidBffIdentityUnavailableError`, or lock timeout) instead of dropping it silently.
- Add a counter for `accounts_unavailable` by reason, so test.lax.bid shows which row of the
  table fires.

## Findings

1. **Medium: the lot panel can be held in its disabled state indefinitely.**
   `fetchLotPageViewer` has no timeout (fetch-lot-page-viewer.client.ts:5), and the island now
   renders `LotBidEntryPending` until it settles (lot-page-viewer-islands.tsx:82). This affects
   signed-out visitors too, the majority on a cached page: they used to see "Sign in to bid" at
   once. They now wait for `/api/lots/:id/me`, which loads the public shell and secondary data. A
   hung request (for example one waiting on the token lock described in cause 1, up to 30 s)
   leaves a disabled button and no way to sign in or bid.
   Fix: add `AbortSignal.timeout` (about 5 s) to the viewer fetch. On abort, resolve as signed
   out, as a failure already does. Add a test for the hang.
2. **Low: a signed-in person whose viewer read fails is still told to sign in.** The read fails
   (a transient session lookup returns null, or the route returns non-2xx), `resolved` becomes
   true and the viewer stays signed out. This blocks nobody, because the sign-in link round-trips
   through the issuer. It is now the only path back to the old wrong copy. Acceptable for this
   PR; a follow-up could show "Try again" when the read failed rather than answered signed out.
3. **Low: the API swallows provisioning errors without a trace**
   (identity-legal-entity-http-application.service.ts:58). A real provisioning bug would now show
   only as an occasional "still missing" 503. Fix: log the caught error at warn before the
   re-read.
4. **Low: the PR body states a cause that cannot apply to the reported users.** Reword it as
   "hardens first-time provisioning" and do not claim it closes the 25 Nov 503s. Keep the
   investigation open, with the logging above.

## The 503 retry does not hide real outages

- There is one retry only. The second 503 becomes `server_error` and the page shows the
  unavailable state.
- `Retry-After` is honoured up to 1 s; an HTTP-date value falls back to 250 ms.
- Only `GET /legal-entities/me` is retried (`fetchAccounts`). `findViewedAccount` and every write
  use other paths with no retry.
- During a sustained outage, load on that one GET at most doubles, and in-flight sharing bounds
  it per session.
- Worst-case added latency is about 1 s plus a second 5 s timeout. That is acceptable.

## Lot panel behaviour checked

- Viewer answers signed out: `resolved` becomes true and "Sign in to bid" shows. Correct.
- Fetch rejects (network error): `.finally` sets `resolved` and the panel shows the signed-out
  gate. It does not block bidding past the failure.
- Effect cleanup: the `cancelled` guard covers `setResolved`. On a change of lot id, `resolved` is
  not reset to false, so the next lot briefly uses the previous viewer. This was already the case
  for `viewer`. It is minor because lot pages remount per route.
- Copy reuses the existing pending button ("Loading the latest bid", disabled, `aria-busy`), so
  there is no new visual or design drift.

## After the fix

Ship once finding 1 has a timeout and finding 3 logs the error. Track the actual cause of the
503s for existing users separately, starting with the logging above.

## Final recheck

Verdict: SHIP

Rechecked at 3ff8e065d. Every finding from the first review is fixed:

- **Lot viewer read:** `fetchLotPageViewer` now aborts after 5 s with `AbortSignal.timeout`.
  The rejection reaches `.finally`, the panel resolves as signed out and shows "Sign in to bid",
  so nothing stays disabled.
- **Accounts read sends a token or nothing:** it now requires a token (`requireBearer`). With no
  token, `BearerUnavailableError` becomes `token_unavailable`, and no anonymous request goes out.
  The wait for the token is capped at 4 s. When the API rejects a token and getting a new one
  then fails, the error propagates (`sendWithKeyRetry` rethrows it) and also becomes
  `token_unavailable`.
- **Request timeout starts at send:** `authedServerFetch` creates `AbortSignal.timeout` inside
  `send`, so the time spent getting a token no longer uses up the request's 5 s.
- **One retry, shared:** the single retry runs inside the load that `AccountsCache` shares, so
  concurrent readers share one retry.
- **Diagnostics:** `accounts_unavailable` logs the reason, upstream status, API error code (64
  characters at most), whether a token was sent, token wait time, fetch time and whether a browser
  account choice was present. `menu_context_unavailable` logs the reason. Neither carries ids,
  names or bodies. The API logs only the provisioning error's class name.

Behaviour of the other callers:

- Other callers of `withBidApiBearer`, including the contact dispatcher, still send the request
  without a token when getting one fails. They now log a `[api-token]` warning with the error
  class name and wait time. The only signature change is `rejected` moving into an options
  object, and both call sites are updated.
- A signed-in person whose token refresh fails sees the same result as before: the unavailable
  state with "Try again", and menu-context answers 503. Before this change the same case went
  through an API 401 that was reported as `server_error`. It now fails sooner, within 4 s, and is
  labelled `token_unavailable`.

Remaining finding:

1. **Low: signed-out visitors fill the accounts log.** `withActingLegalEntity` resolves the
   acting context on every server-side authed fetch, including for people who are signed out.
   With no session cookie the accounts read now throws `no_session`, and `failed()` logs
   `accounts_unavailable` with `token_unavailable` once per signed-out request that carries the
   acting header (http-account-directory.ts `failed`, server-request-headers.ts
   `withBidApiBearer`). Behaviour is fine, and it saves the anonymous API call that used to get a
   401. But this traffic will hide the real post-sign-in failures in the logs. Follow-up: return
   early in `getActingLegalEntityHeader` and `lookupActingContext` when there is no session
   cookie, or skip the log when the cause is `no_session`.

CI is green.
