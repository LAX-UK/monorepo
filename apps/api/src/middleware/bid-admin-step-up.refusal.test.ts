import { STAFF_STEP_UP_REQUIRED } from "@auction/identity-contracts";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { DANGEROUS_STAFF_ACTIONS } from "./dangerous-staff-actions.js";

/**
 * Bid admin answers `step_up_required` with the kit "Confirm it's you" dialog, but the dialog only
 * decides what staff see. This proves the API itself refuses every action group that dialog covers
 * when the sign-in is stale: a request sent straight to the real app (no browser, no dialog) by an
 * administrator whose Identity session is older than the window gets 403 `step_up_required`, and
 * the action never runs. Every dependency is an inert stand-in except the step-up guard (stale)
 * and the suspension check (not suspended).
 */
let signInIsRecent = false;
const isRecent = vi.fn(async () => signInIsRecent);

function inert(): never {
  const target = function inertTarget() {};
  return new Proxy(target, {
    get: (_t, key) => {
      if (key === "then") return undefined;
      if (key === "isRecent") return isRecent;
      if (key === "isSuspended") return async () => false;
      return inert();
    },
    apply: () => inert(),
  }) as never;
}

const env = {
  LOG_LEVEL: "silent",
  NODE_ENV: "test",
  WEB_ORIGIN: "http://localhost",
  REDIS_URL: "redis://localhost",
  OIDC_ISSUER_URL: "http://idp.localhost",
};
const base = inert() as Record<string, unknown>;
const container = new Proxy(base, {
  get: (target, key) => (key === "env" ? env : target[key as string]),
});
const administrator = {
  id: "staff-1",
  scopes: ["bid.read", "bid.write"],
  identitySessionId: "sid-stale",
  role: "staff" as const,
  staffRoles: ["administrator"] as never,
};
const app = createApp(
  container as never,
  env as never,
  { getSessionUser: async () => administrator } as never,
);

/**
 * What each action is sent. Most ask for a recent sign-in whatever the body; a private sale's terms
 * ask only when the change touches the price, a fee, the commission or the costs.
 */
const bodyFor = (id: string) =>
  id === "private-sale.terms" ? JSON.stringify({ version: 1, terms: { priceMinor: 100 } }) : "{}";

/** One registry entry per action group the Bid admin step-up dialog now covers. */
const GROUPS: Record<string, readonly string[]> = {
  "people: role, staff role, invitations, bulk": [
    "user.role",
    "staff.roles.add",
    "invitation.create",
    "user.bulk",
  ],
  "support session": ["impersonation.start"],
  "sign-in protection: email change, two-step policy": [
    "user.email-change",
    "security.staff-two-factor-policy",
  ],
  "buyer agents": ["legal-entity.buyer-agent.grant", "legal-entity.buyer-agent.revoke"],
  "compliance decisions": ["aml.decide", "sof.decide", "sof.document-review"],
  "data requests: erasure and close": ["data-request.enquiry-erasure", "data-request.close"],
  "seller proceeds": ["seller-proceeds.settled-outside", "seller-proceeds.record-signed-agreement"],
  "accounting sync and job queues": [
    "payment.xero-sync",
    "failed-jobs.retry",
    "failed-jobs.discard",
    "failed-jobs.restore",
    "job-queue.job-retry",
    "job-queue.pause",
    "job-queue.resume",
    "job-queue.dead-letter-replay",
  ],
  "collection hours and closures": [
    "collection.place.update",
    "collection.exception.add",
    "collection.exception.remove",
  ],
  "storage terms, charging and waivers": [
    "collection.storage.schedule",
    "collection.storage.charging",
    "collection.storage.cancel",
    "collection.storage.waive",
  ],
  "storage extensions": ["collection.storage.extend"],
  "accounting books: connect, disconnect, try again, book today, release": [
    "xero.oauth-complete",
    "xero.disconnect",
    "books.oauth-complete",
    "books.disconnect",
    "accounting.try-again",
    "accounting.release",
    "accounting.book-today",
  ],
  "blocked payout resolution": ["payout.resolve-blocked"],
  "private sale price and fee changes": ["private-sale.terms"],
  "collection desk": [
    "collection.hand-over",
    "collection.hand-over-undo",
    "collection.not-collected",
    "fulfilment.release",
  ],
  "personal data export": ["export.create"],
};

const byId = new Map(DANGEROUS_STAFF_ACTIONS.map((action) => [action.id, action]));

describe("the API refuses Bid admin's step-up actions on a stale sign-in, without the dialog", () => {
  for (const [group, ids] of Object.entries(GROUPS)) {
    it(group, async () => {
      for (const id of ids) {
        const action = byId.get(id);
        expect(action, `${id} is in the dangerous-action registry`).toBeDefined();
        if (!action) continue;
        isRecent.mockClear();
        const res = await app.request(action.path.replace(/:[A-Za-z]+/g, "x1"), {
          method: action.method,
          headers: { "content-type": "application/json", "idempotency-key": "k-1" },
          body: bodyFor(id),
        });
        expect(res.status, id).toBe(403);
        expect(((await res.json()) as { code?: string }).code, id).toBe(STAFF_STEP_UP_REQUIRED);
        expect(isRecent, `${id} asked Identity, not the browser`).toHaveBeenCalledWith({
          subjectId: "staff-1",
          sessionId: "sid-stale",
        });
      }
    });
  }

  it("asks for a recent sign-in before sending a person to Xero to connect", async () => {
    isRecent.mockClear();
    const res = await app.request("/admin/integrations/xero/oauth/consent-url", {
      headers: { "content-type": "application/json" },
    });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { code?: string }).code).toBe(STAFF_STEP_UP_REQUIRED);
    expect(isRecent).toHaveBeenCalledWith({ subjectId: "staff-1", sessionId: "sid-stale" });
  });

  it("asks for a recent sign-in before sending a person to Zoho to connect Books", async () => {
    isRecent.mockClear();
    const res = await app.request(
      "/admin/finance/integrations/books/oauth/consent-url?organizationId=20121345788&entity=london_auction_xchange",
      { headers: { "content-type": "application/json" } },
    );
    expect(res.status).toBe(403);
    expect(((await res.json()) as { code?: string }).code).toBe(STAFF_STEP_UP_REQUIRED);
    expect(isRecent).toHaveBeenCalledWith({ subjectId: "staff-1", sessionId: "sid-stale" });
  });

  it("lets a private sale's VAT, disclosure and expiry change without a recent sign-in", async () => {
    isRecent.mockClear();
    const res = await app.request("/admin/private-sales/PS-1", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ version: 1, terms: { partiesDisclosed: true } }),
    });
    expect(isRecent).not.toHaveBeenCalled();
    const code = res.headers.get("content-type")?.includes("json")
      ? ((await res.json().catch(() => ({}))) as { code?: string }).code
      : undefined;
    expect(code).not.toBe(STAFF_STEP_UP_REQUIRED);
  });

  it("refuses a private-sale money move (issue the invoice) the same way", async () => {
    const res = await app.request("/admin/private-sales/PS-1/actions/issue_invoice", {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": "k-1" },
      body: "{}",
    });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { code?: string }).code).toBe(STAFF_STEP_UP_REQUIRED);
  });

  it("lets the same actions through the step-up check once the sign-in is recent", async () => {
    signInIsRecent = true;
    try {
      for (const id of [
        "collection.storage.extend",
        "xero.oauth-complete",
        "xero.disconnect",
        "accounting.try-again",
        "accounting.release",
        "accounting.book-today",
        "payout.resolve-blocked",
        "private-sale.terms",
      ]) {
        const action = byId.get(id);
        if (!action) throw new Error(`${id} is not in the registry`);
        isRecent.mockClear();
        const res = await app.request(action.path.replace(/:[A-Za-z]+/g, "x1"), {
          method: action.method,
          headers: { "content-type": "application/json", "idempotency-key": "k-1" },
          body: bodyFor(id),
        });
        expect(isRecent, `${id} asked Identity`).toHaveBeenCalled();
        const code = res.headers.get("content-type")?.includes("json")
          ? ((await res.json().catch(() => ({}))) as { code?: string }).code
          : undefined;
        expect(code, id).not.toBe(STAFF_STEP_UP_REQUIRED);
      }
    } finally {
      signInIsRecent = false;
    }
  });
});
