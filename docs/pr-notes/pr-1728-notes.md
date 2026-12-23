# PR 1728 notes

## CI fix 3

`web vitest (7/8)` failed with `ECONNREFUSED 127.0.0.1:6379`: the web shards had no Redis, and
`visitor-sign-in-limit.redis.integration.test.ts` defaulted to localhost.

- The test is gated on `REDIS_URL` with `describe.skipIf`, like the account and auth Redis tests.
- The `web-vitest` job in `ci.yml` now starts a `redis:7` service and sets `REDIS_URL`, so the test still runs against real Redis in CI.
- The test body is unchanged.
