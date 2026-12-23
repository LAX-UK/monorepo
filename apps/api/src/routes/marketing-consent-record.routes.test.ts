import { Hono } from "hono";
import { ok } from "neverthrow";
import { describe, expect, it, vi } from "vitest";
import type {
  ContainerKycRoutesSlice,
  ContainerOrganisationBuyingRoutesSlice,
  ContainerPaymentHttpRoutesSlice,
  ContainerPrivateSaleDealRoutesSlice,
} from "../container.js";
import { createMarketingConsentMiddleware } from "../middleware/marketing-consent.js";
import type { LegalEntityContext } from "../middleware/require-legal-entity-context.js";
import type { IAuthenticator } from "../services/interfaces/authenticator.js";
import { passThroughAccountOnboarding } from "../testing/pass-through-account-onboarding.middleware.js";
import { createKycRoutes } from "./kyc.js";
import { createOrganisationBuyingRoutes } from "./organisation-buying.js";
import { createPaymentRoutes } from "./payments.js";
import { createPrivateSaleDealRoutes } from "./private-sale-deals.js";

const NOW = new Date("2026-12-22T12:00:00Z");
const lotId = "00000000-0000-4000-8000-000000000001";
const addressId = "00000000-0000-4000-8000-0000000000a1";

/** Marketing granted, with the cookie details and Meta browser ids. */
const GRANTED = {
  "x-lax-consent-marketing": "1",
  "x-lax-consent-meta": JSON.stringify({ v: 1, ts: "2026-12-01T10:00:00.000Z", offered: true }),
  "x-lax-meta-click-ids": JSON.stringify({ fbp: "fb.1.1700000000000.1234567890" }),
};
const JSON_BODY = { "content-type": "application/json" };

function authenticatorFor(role: string): IAuthenticator {
  return {
    getSessionUser: vi.fn().mockResolvedValue({
      id: "user-1",
      role,
      scopes: ["bid.read", "bid.write"],
      staffRoles: [],
    }),
  } as unknown as IAuthenticator;
}

function recorder() {
  return { record: vi.fn().mockResolvedValue(undefined), revokeAllFor: vi.fn() };
}

function withConsent(routes: { fetch: Hono["fetch"] }, path: string) {
  const app = new Hono();
  app.use("*", createMarketingConsentMiddleware({ now: () => NOW }));
  app.route(path, routes as unknown as Hono);
  return app;
}

const baseContainer = (marketingConsentRecorder: ReturnType<typeof recorder>) => ({
  userSuspensionChecker: { isSuspended: vi.fn().mockResolvedValue(false) },
  marketingConsentRecorder,
});

function payments(role = "client") {
  const marketingConsentRecorder = recorder();
  const initiateBuyerCheckout = vi.fn().mockResolvedValue({
    ok: true,
    status: 201,
    data: { paymentId: "pay-1", checkoutUrl: "https://pay.example/c", checkoutRail: "card" },
  });
  const container = {
    ...baseContainer(marketingConsentRecorder),
    finance: { entityStaffPayment: {}, buyerPaymentHttp: { initiateBuyerCheckout } },
    legalEntityRepository: {},
    impersonationAuditService: { recordSessionTimedOut: vi.fn() },
    impersonationSessionService: { validateForRequest: vi.fn() },
  } as unknown as ContainerPaymentHttpRoutesSlice;
  const app = withConsent(
    createPaymentRoutes(container, authenticatorFor(role), passThroughAccountOnboarding),
    "/payments",
  );
  const start = (headers: Record<string, string>) =>
    app.request("/payments", {
      method: "POST",
      headers: { ...JSON_BODY, ...headers },
      body: JSON.stringify({ lotId, addressId }),
    });
  return { start, recorder: marketingConsentRecorder, initiateBuyerCheckout };
}

function paySeveral(opts: { impersonation?: boolean; fail?: boolean } = {}) {
  const marketingConsentRecorder = recorder();
  const context: LegalEntityContext = {
    legalEntityId: "entity-1",
    userId: "user-1",
    role: "owner",
    isPrimaryAdmin: true,
    ...(opts.impersonation ? { isImpersonation: true } : {}),
  } as LegalEntityContext;
  const pay = vi.fn().mockResolvedValue(
    opts.fail
      ? {
          isOk: () => false,
          isErr: () => true,
          match: (_o: unknown, e: (x: unknown) => unknown) =>
            e({ code: "pay_several_nothing_payable", message: "no", status: 409 }),
        }
      : ok({ paymentGroupId: "group-1", checkoutUrl: "https://pay.example/g" }),
  );
  const container = {
    ...baseContainer(marketingConsentRecorder),
    requireLegalEntityContext: async (
      c: { set: (key: string, value: LegalEntityContext) => void },
      next: () => Promise<void>,
    ) => {
      c.set("legalEntityContext", context);
      await next();
    },
    organisationBuying: { paySeveral: { pay } },
  } as unknown as ContainerOrganisationBuyingRoutesSlice;
  const app = withConsent(
    createOrganisationBuyingRoutes(
      container,
      authenticatorFor("client"),
      passThroughAccountOnboarding,
    ),
    "/legal-entities",
  );
  const start = (headers: Record<string, string>) =>
    app.request("/legal-entities/purchases/pay-several", {
      method: "POST",
      headers: { ...JSON_BODY, ...headers },
      body: JSON.stringify({ lotIds: [lotId] }),
    });
  return { start, recorder: marketingConsentRecorder };
}

function privateSale() {
  const marketingConsentRecorder = recorder();
  const pay = vi.fn().mockResolvedValue({
    ok: true,
    paymentId: "ps-pay-1",
    checkoutUrl: "https://pay.example/ps",
    amountMinor: 5,
  });
  const container = {
    ...baseContainer(marketingConsentRecorder),
    finance: { privateSaleDealParties: { pay } },
  } as unknown as ContainerPrivateSaleDealRoutesSlice;
  const app = withConsent(
    createPrivateSaleDealRoutes(container, authenticatorFor("client")),
    "/private-sales",
  );
  const start = (headers: Record<string, string>) =>
    app.request("/private-sales/PS-0012/payment", { method: "POST", headers });
  return { start, recorder: marketingConsentRecorder, pay };
}

function kyc(opts: { refuse?: boolean; role?: string } = {}) {
  const marketingConsentRecorder = recorder();
  const createSession = vi
    .fn()
    .mockResolvedValue(
      opts.refuse
        ? { status: 503, body: { error: "kyc_not_configured" } }
        : { status: 201, body: { data: { sessionId: "veriff-1" } }, kycSessionId: "kyc-1" },
    );
  const container = {
    ...baseContainer(marketingConsentRecorder),
    compliance: { kycHttp: { createSession } },
  } as unknown as ContainerKycRoutesSlice;
  const app = withConsent(
    createKycRoutes(container, authenticatorFor(opts.role ?? "client")),
    "/kyc",
  );
  const start = (headers: Record<string, string>) =>
    app.request("/kyc/session", {
      method: "POST",
      headers: { ...JSON_BODY, ...headers },
      body: JSON.stringify({ returnUrl: "https://example.com/back" }),
    });
  return { start, recorder: marketingConsentRecorder };
}

describe("the four start routes record the marketing choice once", () => {
  it("POST /payments records the payment", async () => {
    const { start, recorder: rec } = payments();
    expect((await start(GRANTED)).status).toBe(201);
    expect(rec.record).toHaveBeenCalledTimes(1);
    expect(rec.record).toHaveBeenCalledWith(
      { kind: "payment", id: "pay-1" },
      "user-1",
      expect.objectContaining({
        ownRequest: true,
        marketingGranted: true,
        meta: expect.objectContaining({ version: 1, marketingOffered: true }),
        clickIds: { fbp: "fb.1.1700000000000.1234567890" },
      }),
    );
  });

  it("POST /purchases/pay-several records the payment group", async () => {
    const { start, recorder: rec } = paySeveral();
    expect((await start(GRANTED)).status).toBe(200);
    expect(rec.record).toHaveBeenCalledTimes(1);
    expect(rec.record).toHaveBeenCalledWith(
      { kind: "payment_group", id: "group-1" },
      "user-1",
      expect.objectContaining({ ownRequest: true, marketingGranted: true }),
    );
  });

  it("POST /private-sales/:ref/payment records the private sale payment", async () => {
    const { start, recorder: rec } = privateSale();
    expect((await start(GRANTED)).status).toBe(200);
    expect(rec.record).toHaveBeenCalledTimes(1);
    expect(rec.record).toHaveBeenCalledWith(
      { kind: "private_sale_payment", id: "ps-pay-1" },
      "user-1",
      expect.objectContaining({ ownRequest: true, marketingGranted: true }),
    );
  });

  it("POST /kyc/session records the identity check session", async () => {
    const { start, recorder: rec } = kyc();
    expect((await start(GRANTED)).status).toBe(201);
    expect(rec.record).toHaveBeenCalledTimes(1);
    expect(rec.record).toHaveBeenCalledWith(
      { kind: "kyc_session", id: "kyc-1" },
      "user-1",
      expect.objectContaining({ ownRequest: true, marketingGranted: true }),
    );
  });

  it("passes a denied or missing marketing header on, so a restart can revoke", async () => {
    const { start, recorder: rec } = payments();
    await start({ "x-lax-consent-marketing": "0" });
    await start({});
    for (const call of rec.record.mock.calls) {
      expect(call[2]).toMatchObject({ ownRequest: true, marketingGranted: false });
    }
    expect(rec.record).toHaveBeenCalledTimes(2);
  });

  it("ignores the cookie details when marketing is not granted", async () => {
    const { start, recorder: rec } = kyc();
    await start({ ...GRANTED, "x-lax-consent-marketing": "0" });
    expect(rec.record.mock.calls[0]?.[2]).toMatchObject({
      marketingGranted: false,
      meta: undefined,
      clickIds: undefined,
    });
  });

  it("never reaches the recorder from a staff payment, which the buyer gate refuses", async () => {
    const { start, recorder: rec } = payments("staff");
    expect((await start(GRANTED)).status).toBe(403);
    expect(rec.record).not.toHaveBeenCalled();
  });

  it("marks a staff request as not the person's own", async () => {
    const { start, recorder: rec } = kyc({ role: "staff" });
    await start(GRANTED);
    expect(rec.record.mock.calls[0]?.[2]).toMatchObject({ ownRequest: false });
  });

  it("marks an admin acting for the account as not the person's own", async () => {
    const { start, recorder: rec } = paySeveral({ impersonation: true });
    await start(GRANTED);
    expect(rec.record.mock.calls[0]?.[2]).toMatchObject({ ownRequest: false });
  });

  it("does not record when the start is refused", async () => {
    const refused = kyc({ refuse: true });
    expect((await refused.start(GRANTED)).status).toBe(503);
    expect(refused.recorder.record).not.toHaveBeenCalled();
    const failed = paySeveral({ fail: true });
    expect((await failed.start(GRANTED)).status).toBe(409);
    expect(failed.recorder.record).not.toHaveBeenCalled();
  });
});
