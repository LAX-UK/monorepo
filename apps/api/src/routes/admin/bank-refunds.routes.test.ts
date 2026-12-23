import { normalizeStaffRoles } from "@auction/types";
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import type { Container } from "../../container.js";
import { DirectBankRefundError } from "../../services/direct-bank-refund/direct-bank-refund.service.js";
import type { IAuthenticator } from "../../services/interfaces/authenticator.js";
import { createAdminRoutes } from "../admin.js";

const PAYMENT = "11111111-1111-4111-8111-111111111111";
const NOTE = "22222222-2222-4222-8222-222222222222";
const REFUND = "33333333-3333-4333-8333-333333333333";

function build(who: { staffRoles: string[]; recent?: boolean } | null) {
  const directBankRefund = {
    list: vi.fn().mockResolvedValue([]),
    get: vi.fn().mockResolvedValue({ id: REFUND, audit: [] }),
    eligible: vi.fn().mockResolvedValue({ paymentId: PAYMENT }),
    request: vi.fn().mockResolvedValue({ id: REFUND }),
    approve: vi.fn().mockResolvedValue({ id: REFUND }),
    record: vi.fn().mockResolvedValue({ id: REFUND }),
    withdraw: vi.fn().mockResolvedValue({ id: REFUND }),
    recordBankSource: vi.fn().mockResolvedValue({ paymentId: PAYMENT }),
    correctBankSource: vi.fn().mockResolvedValue({ paymentId: PAYMENT }),
  };
  const kept = new Map<string, string>();
  const container = {
    env: { LOG_LEVEL: "silent", NODE_ENV: "test" } as never,
    directBankRefund,
    admin: {
      requestLifecycle: {
        isSuspended: vi.fn().mockResolvedValue(false),
        reconcileAdminRequestCookie: vi.fn().mockResolvedValue(undefined),
      },
      stepUp: { isRecent: vi.fn().mockResolvedValue(who?.recent ?? true) },
      idempotencyStore: {
        get: vi.fn(async (k: string) => kept.get(k) ?? null),
        setWithExpiry: vi.fn(async (k: string, v: string) => void kept.set(k, v)),
        tryClaim: vi.fn(async (k: string) => {
          if (kept.has(k)) return false;
          kept.set(k, "__pending__");
          return true;
        }),
        delete: vi.fn(async (k: string) => void kept.delete(k)),
      },
    },
  } as unknown as Container;
  const authenticator: IAuthenticator = {
    getSessionUser: vi.fn().mockResolvedValue(
      who && {
        id: "usr_1",
        identitySessionId: "session-1",
        role: "staff",
        staffRoles: normalizeStaffRoles(who.staffRoles),
        scopes: ["bid.read", "bid.write"],
      },
    ),
  };
  const app = new Hono();
  app.route("/admin", createAdminRoutes(container, authenticator));
  return { app, directBankRefund };
}

const send = (app: Hono, method: string, path: string, body?: unknown, key = "key-0001-abcdef") =>
  app.request(`http://test/admin${path}`, {
    method,
    headers: { "Content-Type": "application/json", "Idempotency-Key": key },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

const WRITES = {
  request: {
    method: "POST",
    path: "/finance/bank-refunds",
    body: {
      paymentId: PAYMENT,
      creditNoteDocumentId: NOTE,
      amountPence: 500,
      reason: "Buyer paid late.",
    },
  },
  approve: { method: "POST", path: `/finance/bank-refunds/${REFUND}/approve`, body: {} },
  record: {
    method: "POST",
    path: `/finance/bank-refunds/${REFUND}/record`,
    body: { paidOn: "2026-12-23" },
  },
  withdraw: {
    method: "POST",
    path: `/finance/bank-refunds/${REFUND}/withdraw`,
    body: { reason: "Asked on the wrong payment." },
  },
  source: {
    method: "PUT",
    path: `/payments/${PAYMENT}/bank-source`,
    body: { sortCode: "12-34-56", accountNumber: "12345678" },
  },
  correction: {
    method: "POST",
    path: `/payments/${PAYMENT}/bank-source/correction`,
    body: { sortCode: "12-34-56", accountNumber: "12345679", reason: "Typed the wrong digits." },
  },
} as const;

const called = (d: ReturnType<typeof build>["directBankRefund"]) =>
  [d.request, d.approve, d.record, d.withdraw, d.recordBankSource, d.correctBankSource].some(
    (f) => f.mock.calls.length > 0,
  );

describe("admin bank refund routes", () => {
  it.each(Object.entries(WRITES))("%s: finance may, other staff may not", async (_name, route) => {
    const finance = build({ staffRoles: ["finance"] });
    expect((await send(finance.app, route.method, route.path, route.body)).status).toBe(200);
    const clerk = build({ staffRoles: ["saleroom_clerk"] });
    expect((await send(clerk.app, route.method, route.path, route.body)).status).toBe(403);
    expect(called(clerk.directBankRefund)).toBe(false);
    const anonymous = build(null);
    expect((await send(anonymous.app, route.method, route.path, route.body)).status).toBe(401);
  });

  it.each(Object.entries(WRITES))(
    "%s: asks for a recent sign-in and does nothing without it",
    async (_name, route) => {
      const { app, directBankRefund } = build({ staffRoles: ["finance"], recent: false });
      const res = await send(app, route.method, route.path, route.body);
      expect(res.status).toBe(403);
      expect(((await res.json()) as { code?: string }).code).toBe("step_up_required");
      expect(called(directBankRefund)).toBe(false);
    },
  );

  it.each(Object.entries(WRITES))("%s: needs an Idempotency-Key", async (_name, route) => {
    const { app, directBankRefund } = build({ staffRoles: ["finance"] });
    const res = await app.request(`http://test/admin${route.path}`, {
      method: route.method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(route.body),
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { code?: string }).code).toBe("idempotency_key_required");
    expect(called(directBankRefund)).toBe(false);
  });

  it("refuses a request that carries a bank account, rather than ignoring it", async () => {
    const { app, directBankRefund } = build({ staffRoles: ["finance"] });
    for (const extra of [{ sortCode: "123456" }, { accountNumber: "12345678" }, { account: {} }]) {
      const res = await send(app, "POST", WRITES.request.path, {
        ...WRITES.request.body,
        ...extra,
      });
      expect(res.status).toBe(400);
    }
    expect(directBankRefund.request).not.toHaveBeenCalled();
  });

  it("passes the key and the body to the request, and the person who asked", async () => {
    const { app, directBankRefund } = build({ staffRoles: ["finance"] });
    await send(app, "POST", WRITES.request.path, WRITES.request.body, "key-9999-abcdef");
    expect(directBankRefund.request).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "usr_1" }),
      WRITES.request.body,
      "key-9999-abcdef",
    );
  });

  it("needs a reason to withdraw a request or to correct a sending account", async () => {
    const { app, directBankRefund } = build({ staffRoles: ["finance"] });
    expect((await send(app, "POST", WRITES.withdraw.path, { reason: "short" })).status).toBe(400);
    expect(
      (await send(app, "POST", WRITES.correction.path, { ...WRITES.correction.body, reason: "" }))
        .status,
    ).toBe(400);
    expect(directBankRefund.withdraw).not.toHaveBeenCalled();
    expect(directBankRefund.correctBankSource).not.toHaveBeenCalled();
    await send(app, "POST", WRITES.withdraw.path, WRITES.withdraw.body);
    expect(directBankRefund.withdraw).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "usr_1" }),
      REFUND,
      WRITES.withdraw.body,
    );
  });

  it("answers the requester's own approval with the refusal sentence and its code", async () => {
    const { app, directBankRefund } = build({ staffRoles: ["finance"] });
    directBankRefund.approve.mockRejectedValue(new DirectBankRefundError("approver_is_requester"));
    const res = await send(app, "POST", WRITES.approve.path, {});
    expect(res.status).toBe(403);
    const json = (await res.json()) as { error: string; code: string };
    expect(json.code).toBe("approver_is_requester");
    expect(json.error).toMatch(/different member of staff/);
  });

  it("lets finance read the list, one refund and the form's destination; turns others away", async () => {
    const finance = build({ staffRoles: ["finance"] });
    for (const path of [
      "/finance/bank-refunds",
      `/finance/bank-refunds/${REFUND}`,
      `/finance/bank-refunds/eligible?paymentId=${PAYMENT}`,
    ]) {
      expect((await finance.app.request(`http://test/admin${path}`)).status).toBe(200);
    }
    expect(finance.directBankRefund.eligible).toHaveBeenCalledWith(PAYMENT);
    expect(finance.directBankRefund.get).toHaveBeenCalledTimes(1);
    const clerk = build({ staffRoles: ["saleroom_clerk"] });
    expect((await clerk.app.request("http://test/admin/finance/bank-refunds")).status).toBe(403);
  });
});
