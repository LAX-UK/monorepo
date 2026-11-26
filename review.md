Verdict: monorepo PR 1765 ready with one low finding to fix; auction-infra PR 77 ready.

Findings (monorepo)
- Low, apps/api/src/middleware/client-address-diagnostic.ts (SSR log middleware): the log line is written whenever the SSR token header is present, without checking its value. Any caller can add the header and produce one log line per request on the test site. Fix: log only when the header value matches API_SSR_CLIENT_IP_TOKEN (constant-time), or rely on the resolved-address middleware flag. Add a test that a wrong value is not logged.
- Info, apps/auth/src/infrastructure/client-address-diagnostic.test.ts: stub resolver returns true for the trusted check, but remote address is null in-process, so the trusted-match true path is untested on auth. Acceptable for a temporary route.
- Info: one token shared by api and auth (single random_password). Acceptable for test only; removal must drop both.

Checks passed
- Startup refusal: schema refinement rejects the setting unless APP_ENV=test or NODE_ENV is not production. Empty string and null become unset; whitespace-only counts as set and is refused in production. APP_ENV defaults to development, so only an explicit test value permits it with NODE_ENV=production.
- Auth: route mounted only when set, same 404 as any unknown path, 401 after a constant-time, length-checked compare; Cache-Control no-store set before the check; token not logged or echoed. Mounted outside the OIDC path prefix.
- Identity boundary: auth change imports only its own modules.
- Terraform: 48 chars, no specials, SECRET type, RUN_TIME, test directory only; no prod change.
- CI: all pass except browser-gates pending at review time (front-end only gate); infra checks all pass.
