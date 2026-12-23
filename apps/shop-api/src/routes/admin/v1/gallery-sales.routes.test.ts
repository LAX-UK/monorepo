import { verifyBearerToken } from "@auction/auth/token-verifier";
import { OIDC_ACR_SILVER } from "@auction/identity-contracts";
import type { ShopStaffRole } from "@auction/shop-domain";
import { describe, expect, it, vi } from "vitest";

vi.mock("@auction/auth/token-verifier", () => ({
  verifyBearerToken: vi.fn(),
}));

import type { AdminRoutesDeps } from "../../../admin-route-deps.js";
import { createShopApiApp } from "../../../app.js";
import { createMinimalShopApiTestDeps } from "../../../test-app-deps.js";

const ADMIN_TOKEN = "admin-token-placeholder-minimum-length";
const ARTWORK_ID = "22222222-2222-4222-8222-222222222222";
const ORDER_ID = "33333333-3333-4333-8333-333333333333";
const KEY = "idem-key-gallery-0001";

const RESULT = {
  orderId: ORDER_ID,
  orderReference: "LAX-S-10041",
  status: "sold" as const,
  printLabel: "7/24",
  editionNumber: 7,
};

const BODY = {
  artworkId: ARTWORK_ID,
  unitPricePence: 45_000,
  clientPartyId: null,
  paidInFull: true,
  paymentMethod: "card_terminal",
  paymentReference: "T-0042",
  fulfilment: "collect_new_cavendish",
};

async function buildApp(
  role: ShopStaffRole,
  options: { enabled?: boolean; admin?: Partial<AdminRoutesDeps> } = {},
) {
  vi.mocked(verifyBearerToken).mockResolvedValue({
    subject: `${role}-subject`,
    payload: {
      scope: "shop.admin",
      acr: OIDC_ACR_SILVER,
      auth_time: Math.floor(Date.now() / 1000),
    },
  } as never);
  const base = createMinimalShopApiTestDeps();
  const deps = createMinimalShopApiTestDeps({
    env: {
      ...base.env,
      SHOP_ADMIN_ENABLED: true,
      SHOP_GALLERY_SALES_ENABLED: options.enabled ?? true,
    },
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

const headers = (key: string | undefined = KEY) => ({
  authorization: `Bearer ${ADMIN_TOKEN}`,
  ...(key ? { "idempotency-key": key } : {}),
});

function gallerySales() {
  return {
    recordSale: vi.fn(async () => RESULT),
    markPaidInFull: vi.fn(async () => RESULT),
    cancelReserved: vi.fn(async () => ({ ...RESULT, status: "cancelled" as const })),
  };
}

describe("gallery sale routes", () => {
  it("are not there while SHOP_GALLERY_SALES_ENABLED is off", async () => {
    const app = await buildApp("shop_admin", { enabled: false });
    for (const url of [
      "/admin/v1/gallery-sales",
      `/admin/v1/gallery-sales/${ORDER_ID}/payment`,
      `/admin/v1/gallery-sales/${ORDER_ID}/cancel`,
    ]) {
      const response = await app.inject({ method: "POST", url, headers: headers(), payload: {} });
      expect(response.statusCode, url).toBe(404);
    }
    await app.close();
  });

  it("records a sale for operations, with the staff member and the idempotency key", async () => {
    const sales = gallerySales();
    const app = await buildApp("operations", { admin: { gallerySales: sales } });
    const response = await app.inject({
      method: "POST",
      url: "/admin/v1/gallery-sales",
      headers: headers(),
      payload: BODY,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(RESULT);
    expect(sales.recordSale).toHaveBeenCalledWith(
      { ...BODY, actorSubjectId: "operations-subject" },
      { idempotencyKey: KEY, actorSubjectId: "operations-subject" },
    );
    await app.close();
  });

  it("refuses staff who cannot change orders, a missing key and an unknown payment method", async () => {
    const sales = gallerySales();
    const finance = await buildApp("finance", { admin: { gallerySales: sales } });
    const refused = await finance.inject({
      method: "POST",
      url: "/admin/v1/gallery-sales",
      headers: headers(),
      payload: BODY,
    });
    expect(refused.statusCode).toBe(403);
    await finance.close();

    const ops = await buildApp("operations", { admin: { gallerySales: sales } });
    const noKey = await ops.inject({
      method: "POST",
      url: "/admin/v1/gallery-sales",
      headers: headers(""),
      payload: BODY,
    });
    expect(noKey.statusCode).toBe(400);
    const cheque = await ops.inject({
      method: "POST",
      url: "/admin/v1/gallery-sales",
      headers: headers(),
      payload: { ...BODY, paymentMethod: "cheque" },
    });
    expect(cheque.statusCode).toBe(400);
    expect(sales.recordSale).not.toHaveBeenCalled();
    await ops.close();
  });

  it("records the full payment and cancels a reserved sale by order", async () => {
    const sales = gallerySales();
    const app = await buildApp("shop_admin", { admin: { gallerySales: sales } });
    const ctx = { idempotencyKey: KEY, actorSubjectId: "shop_admin-subject" };
    const paid = await app.inject({
      method: "POST",
      url: `/admin/v1/gallery-sales/${ORDER_ID}/payment`,
      headers: headers(),
      payload: { paymentMethod: "cash", paymentReference: null },
    });
    expect(paid.statusCode).toBe(200);
    expect(sales.markPaidInFull).toHaveBeenCalledWith(
      {
        orderId: ORDER_ID,
        paymentMethod: "cash",
        paymentReference: null,
        actorSubjectId: "shop_admin-subject",
      },
      ctx,
    );
    const cancelled = await app.inject({
      method: "POST",
      url: `/admin/v1/gallery-sales/${ORDER_ID}/cancel`,
      headers: headers(),
    });
    expect(cancelled.statusCode).toBe(200);
    expect(cancelled.json().status).toBe("cancelled");
    expect(sales.cancelReserved).toHaveBeenCalledWith(
      { orderId: ORDER_ID, actorSubjectId: "shop_admin-subject" },
      ctx,
    );
    await app.close();
  });
});
