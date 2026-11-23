import { verifyBearerToken } from "@auction/auth/token-verifier";
import { OIDC_ACR_SILVER } from "@auction/identity-contracts";
import { SHOP_API_ERROR_CODES } from "@auction/shop-contracts";
import { describe, expect, it, vi } from "vitest";

/*
 * Reviewer test for PR #1620 (final recheck). Not part of the PR.
 * Step-up refusals on both refund routes: fail-closed for missing/invalid auth_time, the handler
 * never runs, and the new `shop_admin_step_up_refused` log carries subject + route only (no token,
 * no auth_time, no claims). Every log call made during the request is captured.
 */

vi.mock("@auction/auth/token-verifier", () => ({ verifyBearerToken: vi.fn() }));

import { createShopApiApp } from "../../../app.js";
import { createMinimalShopApiTestDeps } from "../../../test-app-deps.js";

const TOKEN = "admin-token-SECRET-minimum-length-xyz";

function deps(requestRefund: ReturnType<typeof vi.fn>, retryRefund: ReturnType<typeof vi.fn>) {
  const base = createMinimalShopApiTestDeps();
  return createMinimalShopApiTestDeps({
    env: { ...base.env, SHOP_ADMIN_ENABLED: true, SHOP_PAYOUTS_ENABLED: true },
    staffReader: {
      findActiveByIdentitySubject: async (subject: string) =>
        subject === "finance-subject" ? { roles: ["finance"], identitySubjectId: subject } : null,
      brokerCanAccessClientParty: async () => false,
    },
    admin: { ...base.admin, requestRefund, retryRefund },
  } as never);
}

const now = () => Math.floor(Date.now() / 1000);
const cases: Array<[string, unknown]> = [
  ["missing", undefined],
  ["stale (now-901)", "STALE"],
  ["future (now+30)", "FUTURE"],
  ["string 'abc'", "abc"],
  ["zero", 0],
  ["null", null],
];

for (const url of ["/admin/v1/refunds", "/admin/v1/refunds/retry"]) {
  describe(`step-up refusal on ${url}`, () => {
    for (const [label, raw] of cases) {
      it(`auth_time ${label}: 403 step_up_required, handler not run, log has subject+route only`, async () => {
        const authTime = raw === "STALE" ? now() - 901 : raw === "FUTURE" ? now() + 30 : raw;
        vi.mocked(verifyBearerToken).mockResolvedValueOnce({
          subject: "finance-subject",
          payload: {
            scope: "shop.admin",
            acr: OIDC_ACR_SILVER,
            ...(authTime === undefined ? {} : { auth_time: authTime }),
          },
        } as never);
        const requestRefund = vi.fn();
        const retryRefund = vi.fn();
        const app = createShopApiApp({ deps: deps(requestRefund, retryRefund), logger: false });
        const calls: Array<{ level: string; args: unknown[] }> = [];
        app.addHook("onRequest", async (request) => {
          const log = request.log as unknown as Record<string, (...a: unknown[]) => void>;
          for (const level of ["trace", "debug", "info", "warn", "error", "fatal"]) {
            const orig = log[level]?.bind(log);
            log[level] = (...args: unknown[]) => {
              calls.push({ level, args });
              orig?.(...args);
            };
          }
        });
        await app.ready();
        const response = await app.inject({
          method: "POST",
          url,
          headers: {
            authorization: `Bearer ${TOKEN}`,
            "idempotency-key": "k-1",
            "x-auth-time": String(now()),
          },
          payload: url.endsWith("retry")
            ? { refundId: "00000000-0000-4000-8000-000000000004", auth_time: now() }
            : {
                orderId: "00000000-0000-4000-8000-000000000003",
                amountPence: 100,
                idempotencyKey: "body-key",
                auth_time: now(),
              },
        });
        expect(response.statusCode).toBe(403);
        expect(response.json()).toMatchObject({ code: SHOP_API_ERROR_CODES.STEP_UP_REQUIRED });
        expect(JSON.stringify(response.json())).not.toContain("SECRET");
        expect(requestRefund).not.toHaveBeenCalled();
        expect(retryRefund).not.toHaveBeenCalled();

        const refused = calls.filter((c) => c.args.includes("shop_admin_step_up_refused"));
        expect(refused).toHaveLength(1);
        expect(refused[0]?.level).toBe("warn");
        expect(refused[0]?.args[0]).toEqual({ subject: "finance-subject", route: url });
        // Warn/error lines are the PR's refusal log and the error handler's client-error line.
        // (Fastify's own "request completed" info line is passed the raw reply object and reduced
        // by pino's serializers to statusCode/timing before it is written; it is not this PR's.)
        const all = JSON.stringify(calls.filter((c) => c.level !== "info"));
        expect(calls.filter((c) => c.level !== "info")).toHaveLength(2);
        expect(all).not.toContain("SECRET");
        expect(all).not.toContain("auth_time");
        if (typeof authTime === "number" && authTime > 1000)
          expect(all).not.toContain(String(authTime));
        await app.close();
      });
    }
  });
}
