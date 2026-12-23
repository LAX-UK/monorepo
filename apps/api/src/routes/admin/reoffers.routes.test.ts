import { normalizeStaffRoles } from "@auction/types";
import { Hono } from "hono";
import { err, ok } from "neverthrow";
import { describe, expect, it, vi } from "vitest";
import type { Container } from "../../container.js";
import { LotError } from "../../lib/errors.js";
import type { IAuthenticator } from "../../services/interfaces/authenticator.js";
import { BidReinvoiceService } from "../../services/reinvoice/bid-reinvoice.service.js";
import { ReofferError } from "../../services/reoffer/reoffer-errors.js";
import { createAdminRoutes } from "../admin.js";

const LOT = "11111111-1111-4111-8111-111111111111";
const OFFER = "22222222-2222-4222-8222-222222222222";
const DEFAULT = "33333333-3333-4333-8333-333333333333";
const INVOICE = "44444444-4444-4444-8444-444444444444";
const NEW_INVOICE = "55555555-5555-4555-8555-555555555555";

function build(
  who: { role: string; staffRoles: string[]; recent?: boolean } | null,
  over: { reinvoiceStatus?: BidReinvoiceService["status"] } = {},
) {
  const reoffer = {
    start: { start: vi.fn().mockResolvedValue({ reofferId: OFFER }) },
    consent: { recordForSeller: vi.fn().mockResolvedValue({ reofferId: OFFER }) },
    offer: {
      send: vi.fn().mockResolvedValue({ reofferId: OFFER }),
      withdraw: vi.fn().mockResolvedValue({ reofferId: OFFER }),
    },
    reads: { listForLot: vi.fn().mockResolvedValue([]) },
    preview: {
      previewForLot: vi.fn().mockResolvedValue({ soldOnAtg: false, next: null }),
      buyerDefaultForLot: vi.fn().mockResolvedValue(null),
    },
    reinvoice: {
      status:
        over.reinvoiceStatus ??
        vi.fn().mockResolvedValue(
          ok({
            state: "done",
            canAct: false,
            invoiceId: INVOICE,
            newInvoiceId: INVOICE,
            newInvoiceNumber: null,
          }),
        ),
      reinvoice: vi
        .fn()
        .mockResolvedValue(ok({ newInvoiceId: NEW_INVOICE, lotId: LOT, totalMinor: 120_000 })),
    },
  };
  const kept = new Map<string, string>();
  const idempotencyStore = {
    get: vi.fn(async (key: string) => kept.get(key) ?? null),
    setWithExpiry: vi.fn(async (key: string, value: string) => void kept.set(key, value)),
    tryClaim: vi.fn(async (key: string) => {
      if (kept.has(key)) return false;
      kept.set(key, "__pending__");
      return true;
    }),
    delete: vi.fn(async (key: string) => void kept.delete(key)),
  };
  const container = {
    env: { LOG_LEVEL: "silent", NODE_ENV: "test" } as never,
    reoffer,
    admin: {
      requestLifecycle: {
        isSuspended: vi.fn().mockResolvedValue(false),
        reconcileAdminRequestCookie: vi.fn().mockResolvedValue(undefined),
      },
      stepUp: { isRecent: vi.fn().mockResolvedValue(who?.recent ?? true) },
      idempotencyStore,
    },
  } as unknown as Container;
  const authenticator: IAuthenticator = {
    getSessionUser: vi.fn().mockResolvedValue(
      who && {
        id: "usr_1",
        identitySessionId: "session-1",
        role: who.role,
        staffRoles: normalizeStaffRoles(who.staffRoles),
        scopes: ["bid.read", "bid.write"],
      },
    ),
  };
  const app = new Hono();
  app.route("/admin", createAdminRoutes(container, authenticator));
  return { app, reoffer };
}

/** A real service over stubbed reads: a credited invoice, free to take up again, with late money. */
function realReinvoiceService() {
  const view = {
    facts: {
      invoice: { id: INVOICE, cancelled: true, totalPence: 120_000 },
      creditedPence: 120_000,
      followedByInvoiceId: null,
      lot: "free",
    },
    lotId: LOT,
    lotTitle: "Harbour at dusk",
    buyerLegalEntityId: "ent-buyer",
    buyerAccountName: "Collector Ltd",
    creditedInvoiceNumber: "INV-0042",
    latestDefault: true,
    lateMoney: {
      payer: { buyerId: "buyer-1", buyerLegalEntityId: "ent-buyer" },
      amountPence: 120_000,
      stripePaymentIntentId: "pi_late",
      stripeChargeId: "ch_late",
    },
    paymentRefusal: null,
    lateMoneyRefusal: null,
    followedBy: null as { invoiceId: string; number: string | null } | null,
  };
  const reader = { read: vi.fn().mockImplementation(async () => view) };
  const service = new BidReinvoiceService({
    reader,
    repository: { reinvoice: vi.fn() },
    settings: {
      read: vi
        .fn()
        .mockResolvedValue({ ok: true, value: { bid: { xero: "off", books: "test_org" } } }),
    } as never,
    atg: { soldOnAtg: vi.fn().mockResolvedValue(false) },
    place: { check: vi.fn().mockResolvedValue({ ok: true }) },
    moneyPause: { assertNotPaused: vi.fn().mockResolvedValue(undefined) },
    captureGate: { captureBlock: vi.fn().mockResolvedValue(null) },
    chargeRefunds: { listChargeRefunds: vi.fn().mockResolvedValue([]) },
  });
  return { view, service, status: service.status.bind(service) as BidReinvoiceService["status"] };
}

const post = (app: Hono, path: string, body: unknown) =>
  app.request(`http://test/admin${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

const ROUTES = {
  start: { path: `/lots/${LOT}/reoffers`, body: {} },
  answer: {
    path: `/reoffers/${OFFER}/seller-answer`,
    body: { answer: "given", note: "Phoned the seller" },
  },
  send: { path: `/reoffers/${OFFER}/send`, body: {} },
  withdraw: { path: `/reoffers/${OFFER}/withdraw`, body: { note: "Seller away" } },
} as const;

/** What each staff role gets: buyer default is sales and finance; the seller's answer is auction.manage. */
const MATRIX: Record<string, Record<keyof typeof ROUTES, number>> = {
  administrator: { start: 200, answer: 200, send: 200, withdraw: 200 },
  sales_manager: { start: 200, answer: 200, send: 200, withdraw: 200 },
  // Finance holds the buyer-default permission but is outside the platform shell, as everywhere under /admin.
  finance: { start: 403, answer: 403, send: 403, withdraw: 403 },
  saleroom_clerk: { start: 403, answer: 403, send: 403, withdraw: 403 },
  cataloguer: { start: 403, answer: 403, send: 403, withdraw: 403 },
  specialist: { start: 403, answer: 403, send: 403, withdraw: 403 },
  client_services: { start: 403, answer: 403, send: 403, withdraw: 403 },
  fulfilment: { start: 403, answer: 403, send: 403, withdraw: 403 },
  compliance: { start: 403, answer: 403, send: 403, withdraw: 403 },
  read_only: { start: 403, answer: 403, send: 403, withdraw: 403 },
};

describe("admin re-offer routes", () => {
  describe("permissions", () => {
    for (const [staffRole, expected] of Object.entries(MATRIX)) {
      for (const [name, route] of Object.entries(ROUTES)) {
        const want = expected[name as keyof typeof ROUTES];
        it(`${staffRole} ${want === 200 ? "may" : "may not"} ${name}`, async () => {
          const { app, reoffer } = build({ role: "staff", staffRoles: [staffRole] });
          const res = await post(app, route.path, route.body);
          expect(res.status).toBe(want);
          if (want === 403) {
            for (const service of [
              reoffer.start.start,
              reoffer.consent.recordForSeller,
              reoffer.offer.send,
              reoffer.offer.withdraw,
            ]) {
              expect(service).not.toHaveBeenCalled();
            }
          }
        });
      }
    }

    it("turns away a client account and an anonymous caller", async () => {
      for (const route of Object.values(ROUTES)) {
        const client = build({ role: "client", staffRoles: [] });
        expect((await post(client.app, route.path, route.body)).status).toBe(403);
        const anonymous = build(null);
        expect((await post(anonymous.app, route.path, route.body)).status).toBe(401);
      }
    });

    it("asks for a recent sign-in on every step, and does nothing without one", async () => {
      for (const route of Object.values(ROUTES)) {
        const { app, reoffer } = build({
          role: "staff",
          staffRoles: ["administrator"],
          recent: false,
        });
        const res = await post(app, route.path, route.body);
        expect(res.status).toBe(403);
        expect(((await res.json()) as { code?: string }).code).toBe("step_up_required");
        expect(reoffer.start.start).not.toHaveBeenCalled();
        expect(reoffer.consent.recordForSeller).not.toHaveBeenCalled();
        expect(reoffer.offer.send).not.toHaveBeenCalled();
        expect(reoffer.offer.withdraw).not.toHaveBeenCalled();
      }
    });

    it("lets read-only staff read the offers of a lot but not change them", async () => {
      const { app, reoffer } = build({ role: "staff", staffRoles: ["read_only"] });
      const res = await app.request(`http://test/admin/lots/${LOT}/reoffers`);
      expect(res.status).toBe(200);
      expect(reoffer.reads.listForLot).toHaveBeenCalledWith(LOT);
      const clerk = build({ role: "staff", staffRoles: ["saleroom_clerk"] });
      expect((await clerk.app.request(`http://test/admin/lots/${LOT}/reoffers`)).status).toBe(403);
    });
  });

  describe("reads that show the next bidder and the default", () => {
    const READS = ["reoffers", "reoffer-preview", "buyer-default"] as const;

    it.each(READS)(
      "lets lot readers open %s and turns away other staff, clients and visitors",
      async (path) => {
        const url = `http://test/admin/lots/${LOT}/${path}`;
        for (const staffRole of ["administrator", "sales_manager", "cataloguer", "read_only"]) {
          const { app } = build({ role: "staff", staffRoles: [staffRole] });
          expect((await app.request(url)).status).toBe(200);
        }
        for (const staffRole of ["saleroom_clerk", "client_services", "fulfilment", "compliance"]) {
          const { app } = build({ role: "staff", staffRoles: [staffRole] });
          expect((await app.request(url)).status).toBe(403);
        }
        expect((await build({ role: "client", staffRoles: [] }).app.request(url)).status).toBe(403);
        expect((await build(null).app.request(url)).status).toBe(401);
      },
    );

    it("asks the preview and the default for the lot on the page, with no step-up needed", async () => {
      const { app, reoffer } = build({ role: "staff", staffRoles: ["read_only"], recent: false });
      expect((await app.request(`http://test/admin/lots/${LOT}/reoffer-preview`)).status).toBe(200);
      expect((await app.request(`http://test/admin/lots/${LOT}/buyer-default`)).status).toBe(200);
      expect(reoffer.preview.previewForLot).toHaveBeenCalledWith(LOT);
      expect(reoffer.preview.buyerDefaultForLot).toHaveBeenCalledWith(LOT);
    });
  });

  describe("the re-invoice status read", () => {
    const url = `http://test/admin/invoices/${INVOICE}/reinvoice`;
    const read = async (staffRole: string) => {
      const { status } = realReinvoiceService();
      const { app } = build(
        { role: "staff", staffRoles: [staffRole] },
        { reinvoiceStatus: status },
      );
      const res = await app.request(url);
      return { res, body: (await res.json()) as { data?: unknown } };
    };

    it("answers anyone who can read lots, so the lot page reads it for every viewer", async () => {
      for (const staffRole of ["administrator", "sales_manager", "cataloguer", "read_only"]) {
        expect((await read(staffRole)).res.status).toBe(200);
      }
      for (const staffRole of ["saleroom_clerk", "client_services", "fulfilment", "compliance"]) {
        expect((await read(staffRole)).res.status).toBe(403);
      }
      const client = build({ role: "client", staffRoles: [] });
      expect((await client.app.request(url)).status).toBe(403);
      expect((await build(null).app.request(url)).status).toBe(401);
    });

    it("gives finance access the whole answer: the buyer's account and the money that arrived", async () => {
      const { body } = await read("administrator");
      expect(body.data).toEqual({
        state: "available",
        canAct: true,
        invoiceId: INVOICE,
        creditedInvoiceNumber: "INV-0042",
        lotTitle: "Harbour at dusk",
        buyerAccountName: "Collector Ltd",
        totalMinor: 120_000,
        lateMoneyMinor: 120_000,
      });
    });

    it.each(["sales_manager", "cataloguer", "read_only"])(
      "gives %s the state only: no buyer, no money, no reason",
      async (staffRole) => {
        const { body } = await read(staffRole);
        expect(body.data).toEqual({ state: "available", canAct: false, invoiceId: INVOICE });
      },
    );

    it("tells everyone which invoice follows, by its number, and nothing more", async () => {
      const { view, status } = realReinvoiceService();
      view.followedBy = { invoiceId: NEW_INVOICE, number: "INV-0043" };
      for (const [staffRole, canAct] of [
        ["administrator", true],
        ["read_only", false],
      ] as const) {
        const { app } = build(
          { role: "staff", staffRoles: [staffRole] },
          { reinvoiceStatus: status },
        );
        const body = (await (await app.request(url)).json()) as { data: unknown };
        expect(body.data).toEqual({
          state: "done",
          canAct,
          invoiceId: INVOICE,
          newInvoiceId: NEW_INVOICE,
          newInvoiceNumber: "INV-0043",
        });
      }
    });

    it("still needs finance access to raise the invoice", async () => {
      const { app, reoffer } = build({ role: "staff", staffRoles: ["read_only"] });
      const res = await post(app, `/invoices/${INVOICE}/reinvoice`, { reason: "Paid late" });
      expect(res.status).toBe(403);
      expect(reoffer.reinvoice.reinvoice).not.toHaveBeenCalled();
    });
  });

  describe("validation", () => {
    const admin = { role: "staff", staffRoles: ["administrator"] };

    it.each([
      ["a non-uuid lot", "/lots/not-a-uuid/reoffers", {}],
      ["a non-uuid default", `/lots/${LOT}/reoffers`, { buyerDefaultId: "nope" }],
      ["an unknown field on start", `/lots/${LOT}/reoffers`, { price: 1 }],
      ["an answer without a note (RA3)", `/reoffers/${OFFER}/seller-answer`, { answer: "given" }],
      ["a blank note", `/reoffers/${OFFER}/seller-answer`, { answer: "given", note: "   " }],
      [
        "an answer that is not yes or no",
        `/reoffers/${OFFER}/seller-answer`,
        { answer: "maybe", note: "x" },
      ],
      [
        "a preference on a yes",
        `/reoffers/${OFFER}/seller-answer`,
        { answer: "given", note: "x", declinePreference: "later_sale" },
      ],
      ["a window of 0 days", `/reoffers/${OFFER}/send`, { offerDays: 0 }],
      ["a window of 8 days", `/reoffers/${OFFER}/send`, { offerDays: 8 }],
      ["a window in fractions", `/reoffers/${OFFER}/send`, { offerDays: 1.5 }],
      ["a price on send", `/reoffers/${OFFER}/send`, { priceMinor: 10 }],
      ["a withdrawal without a note", `/reoffers/${OFFER}/withdraw`, {}],
    ])("refuses %s", async (_label, path, body) => {
      const { app, reoffer } = build(admin);
      const res = await post(app, path, body);
      expect([400, 422]).toContain(res.status);
      expect(reoffer.start.start).not.toHaveBeenCalled();
      expect(reoffer.consent.recordForSeller).not.toHaveBeenCalled();
      expect(reoffer.offer.send).not.toHaveBeenCalled();
      expect(reoffer.offer.withdraw).not.toHaveBeenCalled();
    });
  });

  describe("what the routes hand to the services", () => {
    const admin = { role: "staff", staffRoles: ["administrator"] };

    it("starts from the lot and the default on the page", async () => {
      const { app, reoffer } = build(admin);
      await post(app, `/lots/${LOT}/reoffers`, { buyerDefaultId: DEFAULT });
      expect(reoffer.start.start).toHaveBeenCalledWith(
        expect.objectContaining({ userId: "usr_1", role: "staff" }),
        LOT,
        { buyerDefaultId: DEFAULT },
      );
    });

    it("passes the seller's answer, note and preference", async () => {
      const { app, reoffer } = build(admin);
      await post(app, `/reoffers/${OFFER}/seller-answer`, {
        answer: "refused",
        note: "Said no by phone",
        declinePreference: "return_to_me",
      });
      expect(reoffer.consent.recordForSeller).toHaveBeenCalledWith(expect.anything(), OFFER, {
        answer: "refused",
        note: "Said no by phone",
        preferredNext: "return_to_me",
      });
    });

    it("sends with the default window left to the service, or the days staff chose", async () => {
      const { app, reoffer } = build(admin);
      await post(app, `/reoffers/${OFFER}/send`, {});
      await post(app, `/reoffers/${OFFER}/send`, { offerDays: 5 });
      expect(reoffer.offer.send).toHaveBeenNthCalledWith(1, expect.anything(), OFFER, { days: 3 });
      expect(reoffer.offer.send).toHaveBeenNthCalledWith(2, expect.anything(), OFFER, { days: 5 });
    });

    it("withdraws with the note as the reason", async () => {
      const { app, reoffer } = build(admin);
      await post(app, `/reoffers/${OFFER}/withdraw`, { note: "Seller away" });
      expect(reoffer.offer.withdraw).toHaveBeenCalledWith(expect.anything(), OFFER, {
        reason: "Seller away",
      });
    });
  });

  describe("errors", () => {
    it("answers a refusal with its status, code and words", async () => {
      const { app, reoffer } = build({ role: "staff", staffRoles: ["administrator"] });
      reoffer.offer.send.mockRejectedValueOnce(
        new ReofferError("artwork_offered_elsewhere", "This artwork is in a private sale."),
      );
      const res = await post(app, `/reoffers/${OFFER}/send`, {});
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({
        error: "This artwork is in a private sale.",
        code: "artwork_offered_elsewhere",
      });
      reoffer.start.start.mockRejectedValueOnce(new ReofferError("money_paused", "Paused."));
      expect((await post(app, `/lots/${LOT}/reoffers`, {})).status).toBe(423);
      reoffer.start.start.mockRejectedValueOnce(
        new ReofferError("lot_not_found", "Lot not found."),
      );
      expect((await post(app, `/lots/${LOT}/reoffers`, {})).status).toBe(404);
    });
  });
});

describe("admin re-invoice routes", () => {
  const path = `/invoices/${INVOICE}/reinvoice`;
  const send = (
    app: Hono,
    key: string | null,
    body: unknown = { reason: "Paid after the default" },
  ) =>
    app.request(`http://test/admin${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(key ? { "Idempotency-Key": key } : {}),
      },
      body: JSON.stringify(body),
    });

  it("lets an administrator raise the invoice, passing who and why, and answers with the new one", async () => {
    const { app, reoffer } = build({ role: "staff", staffRoles: ["administrator"] });
    const res = await send(app, "key-reinvoice-1");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      data: { newInvoiceId: NEW_INVOICE, lotId: LOT, totalMinor: 120_000 },
    });
    expect(reoffer.reinvoice.reinvoice).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "usr_1" }),
      INVOICE,
      { reason: "Paid after the default" },
    );
  });

  it("makes one new invoice when the same request is submitted twice: the second gets the first answer", async () => {
    const { app, reoffer } = build({ role: "staff", staffRoles: ["administrator"] });
    const first = await send(app, "key-reinvoice-2");
    const second = await send(app, "key-reinvoice-2");
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(second.headers.get("Idempotent-Replayed")).toBe("true");
    expect(await second.json()).toEqual(await first.clone().json());
    expect(reoffer.reinvoice.reinvoice).toHaveBeenCalledTimes(1);
  });

  it("asks for an Idempotency-Key and does nothing without one", async () => {
    const { app, reoffer } = build({ role: "staff", staffRoles: ["administrator"] });
    const res = await send(app, null);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { code?: string }).code).toBe("idempotency_key_required");
    expect(reoffer.reinvoice.reinvoice).not.toHaveBeenCalled();
  });

  it("asks for a recent sign-in, and does nothing without one", async () => {
    const { app, reoffer } = build({ role: "staff", staffRoles: ["administrator"], recent: false });
    const res = await send(app, "key-reinvoice-3");
    expect(res.status).toBe(403);
    expect(((await res.json()) as { code?: string }).code).toBe("step_up_required");
    expect(reoffer.reinvoice.reinvoice).not.toHaveBeenCalled();
  });

  it("turns away staff without finance write access, a client account and an anonymous caller", async () => {
    for (const staffRole of ["sales_manager", "cataloguer", "client_services", "read_only"]) {
      const { app, reoffer } = build({ role: "staff", staffRoles: [staffRole] });
      expect((await send(app, `key-${staffRole}`)).status).toBe(403);
      expect(reoffer.reinvoice.reinvoice).not.toHaveBeenCalled();
    }
    expect((await send(build({ role: "client", staffRoles: [] }).app, "key-client")).status).toBe(
      403,
    );
    expect((await send(build(null).app, "key-anon")).status).toBe(401);
  });

  it("refuses a blank reason before anything runs", async () => {
    const { app, reoffer } = build({ role: "staff", staffRoles: ["administrator"] });
    expect((await send(app, "key-reinvoice-4", { reason: "  " })).status).toBe(400);
    expect(reoffer.reinvoice.reinvoice).not.toHaveBeenCalled();
  });

  it("passes the service's refusal on with its status and code", async () => {
    const { app, reoffer } = build({ role: "staff", staffRoles: ["administrator"] });
    reoffer.reinvoice.reinvoice.mockResolvedValueOnce(
      err(
        new LotError(
          "A new invoice has already been raised for this sale.",
          409,
          "already_followed",
        ),
      ),
    );
    const res = await send(app, "key-reinvoice-5");
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({
      error: "A new invoice has already been raised for this sale.",
      code: "already_followed",
    });
  });

  it("lets finance see where the action stands", async () => {
    const { app, reoffer } = build({ role: "staff", staffRoles: ["administrator"] });
    const res = await app.request(`http://test/admin${path}`);
    expect(res.status).toBe(200);
    expect(reoffer.reinvoice.status).toHaveBeenCalledWith(
      expect.objectContaining({ role: "staff" }),
      INVOICE,
    );
  });

  it("lets someone who can only read lots ask too: the service decides what they are shown", async () => {
    const { app, reoffer } = build({ role: "staff", staffRoles: ["read_only"] });
    const res = await app.request(`http://test/admin${path}`);
    expect(res.status).toBe(200);
    expect(reoffer.reinvoice.status).toHaveBeenCalledWith(
      expect.objectContaining({ role: "staff" }),
      INVOICE,
    );
  });
});
