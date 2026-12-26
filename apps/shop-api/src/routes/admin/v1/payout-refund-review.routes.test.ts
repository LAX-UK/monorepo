import { verifyBearerToken } from "@auction/auth/token-verifier";
import { OIDC_ACR_SILVER } from "@auction/identity-contracts";
import { SHOP_API_ERROR_CODES } from "@auction/shop-contracts";
import type { ShopStaffRole } from "@auction/shop-domain";
import { describe, expect, it, vi } from "vitest";

vi.mock("@auction/auth/token-verifier", () => ({
  verifyBearerToken: vi.fn(),
}));

import type { AdminRoutesDeps } from "../../../admin-route-deps.js";
import { createShopApiApp } from "../../../app.js";
import { createMinimalShopApiTestDeps } from "../../../test-app-deps.js";

const PAYOUT_ID = "99999999-9999-4999-8999-999999999999";
const ADJUSTMENT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const URL = `/admin/v1/payouts/${PAYOUT_ID}/refund-review`;

const ROLES: ShopStaffRole[] = [
  "shop_admin",
  "account_manager",
  "broker",
  "operations",
  "finance",
  "catalogue_editor",
];
/** Whoever holds `payout.mark_paid`, which is what reviewing a refund needs (D10). */
const CAN_REVIEW: ShopStaffRole[] = ["shop_admin", "finance"];

const body = (over: Record<string, unknown> = {}) => ({
  payoutVersion: 3,
  adjustments: [
    {
      adjustmentId: ADJUSTMENT_ID,
      version: 2,
      artistPence: 6_000,
      deliveryPence: 0,
      goodwillPence: 0,
    },
  ],
  ...over,
});

async function buildApp(
  role: ShopStaffRole,
  options: { authAgeSeconds?: number; admin?: Partial<AdminRoutesDeps> } = {},
) {
  vi.mocked(verifyBearerToken).mockResolvedValue({
    subject: `${role}-subject`,
    payload: {
      scope: "shop.admin",
      acr: OIDC_ACR_SILVER,
      auth_time: Math.floor(Date.now() / 1000) - (options.authAgeSeconds ?? 0),
    },
  } as never);
  const base = createMinimalShopApiTestDeps();
  const deps = createMinimalShopApiTestDeps({
    env: { ...base.env, SHOP_ADMIN_ENABLED: true, SHOP_PAYOUTS_ENABLED: true },
    staffReader: {
      findActiveByIdentitySubject: async (subject: string) =>
        subject === `${role}-subject` ? { roles: [role], identitySubjectId: subject } : null,
      brokerCanAccessClientParty: async () => false,
    },
  });
  Object.assign(deps.admin, options.admin ?? {});
  const app = createShopApiApp({ deps, logger: false });
  await app.ready();
  return app;
}

const post = (
  app: Awaited<ReturnType<typeof buildApp>>,
  payload: unknown = body(),
  key: string | null = "review-key-0001",
) =>
  app.inject({
    method: "POST",
    url: URL,
    headers: {
      authorization: "Bearer admin-token-placeholder-minimum-length",
      ...(key ? { "idempotency-key": key } : {}),
    },
    payload: payload as never,
  });

describe("POST /admin/v1/payouts/:id/refund-review", () => {
  it.each(ROLES.map((role) => ({ role, allowed: CAN_REVIEW.includes(role) })))(
    "$role may review: $allowed",
    async ({ role, allowed }) => {
      const reviewPayoutRefund = vi.fn(async () => ({
        payoutId: PAYOUT_ID,
        status: "due",
        refundedPence: 6_000,
        netPence: 34_000,
        cancelled: false,
        owedBack: false,
        held: false,
      }));
      const app = await buildApp(role, { admin: { reviewPayoutRefund } });
      const response = await post(app);
      expect(response.statusCode).toBe(allowed ? 200 : 403);
      expect(reviewPayoutRefund).toHaveBeenCalledTimes(allowed ? 1 : 0);
      await app.close();
    },
  );

  it("needs a recent sign-in, and does nothing without one", async () => {
    const reviewPayoutRefund = vi.fn();
    const app = await buildApp("finance", { authAgeSeconds: 3600, admin: { reviewPayoutRefund } });
    const response = await post(app);
    expect(response.statusCode).toBe(403);
    expect(response.json().code).toBe(SHOP_API_ERROR_CODES.STEP_UP_REQUIRED);
    expect(reviewPayoutRefund).not.toHaveBeenCalled();
    await app.close();
  });

  it("passes the payout, the figures shown, the reason, the reviewer and the idempotency key on", async () => {
    const reviewPayoutRefund = vi.fn(async () => ({
      payoutId: PAYOUT_ID,
      status: "due",
      refundedPence: 4_000,
      netPence: 36_000,
      cancelled: false,
      owedBack: false,
      held: false,
    }));
    const app = await buildApp("finance", { admin: { reviewPayoutRefund } });
    const response = await post(
      app,
      body({
        adjustments: [
          {
            adjustmentId: ADJUSTMENT_ID,
            version: 2,
            artistPence: 4_000,
            deliveryPence: 0,
            goodwillPence: 2_000,
          },
        ],
        note: "Artist agreed to share the cost",
      }),
    );
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ payoutId: PAYOUT_ID, netPence: 36_000 });
    expect(reviewPayoutRefund).toHaveBeenCalledWith({
      payoutId: PAYOUT_ID,
      payoutVersion: 3,
      adjustments: [
        {
          adjustmentId: ADJUSTMENT_ID,
          version: 2,
          artistPence: 4_000,
          deliveryPence: 0,
          goodwillPence: 2_000,
        },
      ],
      note: "Artist agreed to share the cost",
      actorSubjectId: "finance-subject",
      idempotencyKey: "review-key-0001",
    });
    await app.close();
  });

  it("needs an idempotency key", async () => {
    const reviewPayoutRefund = vi.fn();
    const app = await buildApp("finance", { admin: { reviewPayoutRefund } });
    const response = await post(app, body(), null);
    expect(response.statusCode).toBeGreaterThanOrEqual(400);
    expect(response.statusCode).toBeLessThan(500);
    expect(reviewPayoutRefund).not.toHaveBeenCalled();
    await app.close();
  });

  it.each([
    ["no refunds listed", body({ adjustments: [] })],
    [
      "a negative amount",
      body({
        adjustments: [
          {
            adjustmentId: ADJUSTMENT_ID,
            version: 2,
            artistPence: -1,
            deliveryPence: 0,
            goodwillPence: 6_001,
          },
        ],
      }),
    ],
    [
      "a fractional amount",
      body({
        adjustments: [
          {
            adjustmentId: ADJUSTMENT_ID,
            version: 2,
            artistPence: 10.5,
            deliveryPence: 0,
            goodwillPence: 0,
          },
        ],
      }),
    ],
    ["no payout version", { adjustments: body().adjustments }],
    ["a reason over 500 characters", body({ note: "x".repeat(501) })],
  ])("rejects %s", async (_label, payload) => {
    const reviewPayoutRefund = vi.fn();
    const app = await buildApp("finance", { admin: { reviewPayoutRefund } });
    expect((await post(app, payload)).statusCode).toBe(400);
    expect(reviewPayoutRefund).not.toHaveBeenCalled();
    await app.close();
  });
});

describe("GET /admin/v1/payouts/:id/refund-review", () => {
  const review = {
    payoutId: PAYOUT_ID,
    payoutVersion: 3,
    status: "pending_refund_period",
    payeeName: "Mira Hale",
    orderId: "88888888-8888-4888-8888-888888888888",
    orderReference: "LAX-S-10432",
    itemLabel: "Harbour Print · 12/50",
    grossPence: 40_000,
    deductionsPence: 0,
    refundedPence: 0,
    netPence: 40_000,
    payoutDueAt: "2026-12-18T00:00:00.000Z",
    paidAt: null,
    possessionRecorded: true,
    disputeOpen: false,
    artistRoomPence: 40_000,
    holds: ["Refund review"],
    adjustments: [],
  };

  it.each(ROLES.map((role) => ({ role, allowed: CAN_REVIEW.includes(role) })))(
    "$role may read it: $allowed",
    async ({ role, allowed }) => {
      const getPayoutRefundReview = vi.fn(async () => review);
      const { adminRead } = createMinimalShopApiTestDeps().admin;
      const app = await buildApp(role, {
        admin: {
          adminRead: { ...adminRead, payouts: { ...adminRead.payouts, getPayoutRefundReview } },
        },
      });
      const response = await app.inject({
        method: "GET",
        url: URL,
        headers: { authorization: "Bearer admin-token-placeholder-minimum-length" },
      });
      expect(response.statusCode).toBe(allowed ? 200 : 403);
      expect(getPayoutRefundReview).toHaveBeenCalledTimes(allowed ? 1 : 0);
      if (allowed) expect(response.json().payeeName).toBe("Mira Hale");
      await app.close();
    },
  );
});
