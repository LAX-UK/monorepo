import {
  type CapabilityRequirement,
  DATA_REQUESTS_MANAGE_ACCESS,
  DELIVERY_REPLAY_ACCESS,
  DISPUTE_ALLOCATION_WRITE_ACCESS,
  EMAIL_ADMIN_ACCESS,
  EMAIL_BLOCK_LIFT_ACCESS,
  EMAIL_DELIVERY_READ_ACCESS,
  ENQUIRIES_ACCESS,
  ENQUIRY_ROUTING_MANAGE_ACCESS,
  FAILED_JOBS_ANY_SOURCE_ACT_ACCESS,
  FAILED_JOBS_ANY_SOURCE_READ_ACCESS,
  FAILED_JOBS_READ_ACCESS,
  FAILED_JOB_SOURCE_ACCESS,
  type FailedJobSource,
  MARKETING_EVENTS_REPLAY_ACCESS,
  PAYMENT_MANUAL_REVIEW_WRITE_ACCESS,
  PAYMENT_WRITE_ACCESS,
  SALES_ACCESS,
  STAFF_EMAIL_CHANGE_ACCESS,
  type StaffRoles,
  type UserRole,
  type UserStaffRole,
  WITHDRAWAL_DECISION_ACCESS,
  userHasAccessTo,
  userStaffRoles,
} from "@auction/types";
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import type { Container } from "../container.js";
import { requirePlatformFinanceWrite } from "../middleware/require-capability.js";
import type { IAuthenticator } from "../services/interfaces/authenticator.js";
import { InMemoryIdempotencyStore, stubStepUpGuard } from "../testing/staff-mutation-guards.js";
import { createAdminRoutes } from "./admin.js";

/**
 * The admin web UI decides whether to show an action from a shared rule in `@auction/types`
 * (`PAYMENT_WRITE_ACCESS`, `WITHDRAWAL_DECISION_ACCESS`, ...). The API route behind the action
 * must accept exactly the roles that rule allows. This test calls each real route as every
 * staff role and compares the answer with the rule, so a button can never be offered to a role
 * whose request the API refuses, and a route cannot be narrowed without the UI following.
 */

const SALE_ID = "00000000-0000-4000-8000-000000000001";
const LOT_ID = "00000000-0000-4000-8000-000000000002";
const PAYMENT_ID = "00000000-0000-4000-8000-000000000003";
const ENQUIRY_ID = "00000000-0000-4000-8000-000000000004";
const PERSON_ID = "00000000-0000-4000-8000-000000000005";

function buildApp(staffRoles: StaffRoles | undefined) {
  const container = {
    env: { LOG_LEVEL: "silent", NODE_ENV: "test" } as never,
    admin: {
      requestLifecycle: {
        isSuspended: vi.fn().mockResolvedValue(false),
        reconcileAdminRequestCookie: vi.fn().mockResolvedValue(undefined),
      },
      stepUp: stubStepUpGuard(true),
      idempotencyStore: new InMemoryIdempotencyStore(),
    },
    redis: {},
  } as unknown as Container;
  const authenticator: IAuthenticator = {
    getSessionUser: vi.fn().mockResolvedValue({
      id: "staff-user-id",
      role: "staff",
      staffRoles,
      scopes: ["bid.read", "bid.write"],
      identitySessionId: "session-1",
    }),
  };
  const app = new Hono();
  app.route("/admin", createAdminRoutes(container, authenticator));
  return app;
}

type AdminAction = {
  /** What the UI hides or shows. */
  name: string;
  rule: CapabilityRequirement;
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  path: string;
  body?: unknown;
  /** Roles the rule is documented to allow; pins the matrix so a change is a visible diff. */
  expectedRoles: UserStaffRole[];
};

const ACTIONS: AdminAction[] = [
  {
    name: "release a manual-review payment",
    rule: PAYMENT_MANUAL_REVIEW_WRITE_ACCESS,
    method: "POST",
    path: `/admin/payments/${PAYMENT_ID}/capture-and-process`,
    expectedRoles: ["administrator", "finance"],
  },
  {
    name: "record a bank transfer for a held payment",
    rule: PAYMENT_MANUAL_REVIEW_WRITE_ACCESS,
    method: "POST",
    path: `/admin/payments/${PAYMENT_ID}/record-bank-transfer`,
    body: { reference: "FPS 20261204 0042", receivedOn: "2026-12-04" },
    expectedRoles: ["administrator", "finance"],
  },
  {
    name: "refund a manual-review payment",
    rule: PAYMENT_MANUAL_REVIEW_WRITE_ACCESS,
    method: "POST",
    path: `/admin/payments/${PAYMENT_ID}/refund-buyer`,
    expectedRoles: ["administrator", "finance"],
  },
  {
    name: "refund a combined payment's courier charge",
    rule: PAYMENT_MANUAL_REVIEW_WRITE_ACCESS,
    method: "POST",
    path: `/admin/payment-groups/${PAYMENT_ID}/deliveries/${PAYMENT_ID}/refund`,
    body: { reason: "Buyer collected the lot in person instead." },
    expectedRoles: ["administrator", "finance"],
  },
  {
    name: "allocate a dispute to invoices",
    rule: DISPUTE_ALLOCATION_WRITE_ACCESS,
    method: "POST",
    path: `/admin/finance/dispute-cases/${PAYMENT_ID}/allocation`,
    body: {
      expectedVersion: 1,
      lines: [{ paymentId: PAYMENT_ID, amountPence: 1000 }],
      note: "Split across the three invoices on the charge.",
    },
    expectedRoles: ["administrator", "finance"],
  },
  {
    name: "approve a withdrawal request",
    rule: WITHDRAWAL_DECISION_ACCESS,
    method: "POST",
    path: `/admin/lots/${LOT_ID}/approve-withdrawal-request`,
    expectedRoles: ["administrator", "sales_manager"],
  },
  {
    name: "decline a withdrawal request",
    rule: WITHDRAWAL_DECISION_ACCESS,
    method: "POST",
    path: `/admin/lots/${LOT_ID}/decline-withdrawal-request`,
    body: { reason: "The lot is already in a catalogue." },
    expectedRoles: ["administrator", "sales_manager"],
  },
  {
    name: "list dead-lettered deliveries",
    rule: FAILED_JOBS_READ_ACCESS,
    method: "GET",
    path: "/admin/system/delivery/dead-letter",
    expectedRoles: ["administrator", "read_only"],
  },
  {
    name: "open a domain delivery",
    rule: FAILED_JOBS_READ_ACCESS,
    method: "GET",
    path: "/admin/system/delivery/42",
    expectedRoles: ["administrator", "read_only"],
  },
  {
    name: "replay a dead-lettered delivery",
    rule: DELIVERY_REPLAY_ACCESS,
    method: "POST",
    path: "/admin/system/delivery/42/replay",
    expectedRoles: ["administrator"],
  },
  {
    name: "put marketing events back on the outbox queue",
    rule: MARKETING_EVENTS_REPLAY_ACCESS,
    method: "POST",
    path: "/admin/marketing-events/replay",
    body: { from: "2026-01-01T00:00:00.000Z", to: "2026-01-02T00:00:00.000Z" },
    expectedRoles: ["administrator"],
  },
  {
    name: "retry a webhook delivery",
    rule: DELIVERY_REPLAY_ACCESS,
    method: "POST",
    path: "/admin/system/delivery/webhook/retry",
    body: { eventKey: "evt_1" },
    expectedRoles: ["administrator"],
  },
  {
    name: "open the failed jobs list",
    rule: FAILED_JOBS_ANY_SOURCE_READ_ACCESS,
    method: "GET",
    path: "/admin/system/failed-jobs",
    expectedRoles: ["administrator", "finance", "read_only"],
  },
  {
    name: "open one failed job",
    rule: FAILED_JOBS_ANY_SOURCE_READ_ACCESS,
    method: "GET",
    path: "/admin/system/failed-jobs/delivery%3A42",
    expectedRoles: ["administrator", "finance", "read_only"],
  },
  {
    name: "retry failed jobs",
    rule: FAILED_JOBS_ANY_SOURCE_ACT_ACCESS,
    method: "POST",
    path: "/admin/system/failed-jobs/retry",
    body: { ids: ["dlq:email:1"], confirmRepeat: true },
    expectedRoles: ["administrator", "finance"],
  },
  {
    name: "discard failed jobs",
    rule: FAILED_JOBS_ANY_SOURCE_ACT_ACCESS,
    method: "POST",
    path: "/admin/system/failed-jobs/discard",
    body: { ids: ["dlq:email:1"], reason: "duplicate" },
    expectedRoles: ["administrator", "finance"],
  },
  {
    name: "restore discarded failed jobs",
    rule: FAILED_JOBS_ANY_SOURCE_ACT_ACCESS,
    method: "POST",
    path: "/admin/system/failed-jobs/restore",
    body: { ids: ["dlq:email:1"] },
    expectedRoles: ["administrator", "finance"],
  },
  {
    name: "list enquiries",
    rule: ENQUIRIES_ACCESS,
    method: "GET",
    path: "/admin/enquiries",
    expectedRoles: ["administrator", "sales_manager", "specialist", "client_services"],
  },
  {
    name: "open an enquiry",
    rule: ENQUIRIES_ACCESS,
    method: "GET",
    path: `/admin/enquiries/${ENQUIRY_ID}`,
    expectedRoles: ["administrator", "sales_manager", "specialist", "client_services"],
  },
  {
    name: "change an enquiry",
    rule: ENQUIRIES_ACCESS,
    method: "PATCH",
    path: "/admin/enquiries/E-1042",
    body: { version: 1, note: "Called the seller." },
    expectedRoles: ["administrator", "sales_manager", "specialist", "client_services"],
  },
  {
    name: "mark an enquiry handled",
    rule: ENQUIRIES_ACCESS,
    method: "POST",
    path: `/admin/enquiries/${ENQUIRY_ID}/handled`,
    expectedRoles: ["administrator", "sales_manager", "specialist", "client_services"],
  },
  {
    name: "read the enquiry routing",
    rule: ENQUIRIES_ACCESS,
    method: "GET",
    path: "/admin/enquiry-routing",
    expectedRoles: ["administrator", "sales_manager", "specialist", "client_services"],
  },
  {
    name: "list who an enquiry may be given to",
    rule: ENQUIRIES_ACCESS,
    method: "GET",
    path: "/admin/enquiry-assignees",
    expectedRoles: ["administrator", "sales_manager", "specialist", "client_services"],
  },
  {
    name: "change the enquiry routing",
    rule: ENQUIRY_ROUTING_MANAGE_ACCESS,
    method: "PUT",
    path: "/admin/enquiry-routing",
    body: { rules: [] },
    expectedRoles: ["administrator", "sales_manager"],
  },
  {
    name: "move a person's account to a new email address",
    rule: STAFF_EMAIL_CHANGE_ACCESS,
    method: "POST",
    path: `/admin/users/${PERSON_ID}/email-change`,
    body: {
      newEmail: "new@example.com",
      reason: "Lost the old mailbox; caller matched the KYC record.",
      proof: { kind: "id_check", reference: "IDV-2291" },
    },
    expectedRoles: ["administrator", "client_services"],
  },
  {
    name: "cancel a person's pending email change",
    rule: STAFF_EMAIL_CHANGE_ACCESS,
    method: "POST",
    path: `/admin/users/${PERSON_ID}/email-change/cancel`,
    body: { reason: "Caller found the old mailbox again." },
    expectedRoles: ["administrator", "client_services"],
  },
  {
    name: "see the KYC record to match for an email change",
    rule: STAFF_EMAIL_CHANGE_ACCESS,
    method: "GET",
    path: `/admin/users/${PERSON_ID}/email-change/kyc-record`,
    expectedRoles: ["administrator", "client_services"],
  },
  {
    name: "open a person's email delivery",
    rule: EMAIL_DELIVERY_READ_ACCESS,
    method: "GET",
    path: "/admin/users/person-1/email-delivery",
    expectedRoles: ["administrator", "client_services", "read_only"],
  },
  {
    name: "lift a block on a person's email",
    rule: EMAIL_BLOCK_LIFT_ACCESS,
    method: "POST",
    path: "/admin/users/person-1/email-delivery/lift",
    body: { reason: "mailbox_fixed", expectedSince: "2026-11-01T10:00:00.000Z" },
    expectedRoles: ["administrator", "client_services"],
  },
  {
    name: "lift an email block by its address hash",
    rule: EMAIL_ADMIN_ACCESS,
    method: "DELETE",
    path: `/admin/email/suppressions/${"a".repeat(64)}`,
    body: { reason: "mailbox_fixed", expectedSince: "2026-11-01T10:00:00.000Z" },
    expectedRoles: ["administrator"],
  },
  {
    name: "open the data requests list",
    rule: DATA_REQUESTS_MANAGE_ACCESS,
    method: "GET",
    path: "/admin/data-requests",
    expectedRoles: ["administrator", "compliance"],
  },
  {
    name: "open a data request's record",
    rule: DATA_REQUESTS_MANAGE_ACCESS,
    method: "GET",
    path: "/admin/data-requests/DR-0001",
    expectedRoles: ["administrator", "compliance"],
  },
  {
    name: "close a data request",
    rule: DATA_REQUESTS_MANAGE_ACCESS,
    method: "POST",
    path: "/admin/data-requests/DR-0001/close",
    body: { version: 1, outcome: "sent" },
    expectedRoles: ["administrator", "compliance"],
  },
  {
    name: "list sale registrations",
    rule: SALES_ACCESS,
    method: "GET",
    path: `/admin/sales/${SALE_ID}/registrations`,
    expectedRoles: ["administrator", "sales_manager"],
  },
  {
    name: "approve a sale registration",
    rule: SALES_ACCESS,
    method: "POST",
    path: `/admin/sales/${SALE_ID}/registrations/${PAYMENT_ID}/approve`,
    expectedRoles: ["administrator", "sales_manager"],
  },
];

async function statusFor(action: AdminAction, role: UserStaffRole): Promise<number> {
  const res = await buildApp([role]).request(`http://test${action.path}`, {
    method: action.method,
    ...(action.body !== undefined
      ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(action.body) }
      : {}),
  });
  return res.status;
}

describe("admin action rules match the API routes", () => {
  for (const action of ACTIONS) {
    describe(action.name, () => {
      it.each(userStaffRoles)("%s: the route answers as the shared rule says", async (role) => {
        const status = await statusFor(action, role);
        const uiShowsAction = userHasAccessTo("staff" as UserRole, [role], action.rule);
        const apiRefuses = status === 401 || status === 403;
        expect(apiRefuses).toBe(!uiShowsAction);
      });

      it("allows exactly the documented roles", () => {
        const allowed = userStaffRoles.filter((role) =>
          userHasAccessTo("staff" as UserRole, [role], action.rule),
        );
        expect([...allowed].sort()).toEqual([...action.expectedRoles].sort());
      });
    });
  }

  it("lets finance reach the payments list through the finance shell", async () => {
    const res = await buildApp(["finance"]).request("http://test/admin/payments");
    expect([401, 403]).not.toContain(res.status);
    const denied = await buildApp(["sales_manager"]).request("http://test/admin/payments");
    expect(denied.status).toBe(403);
  });
});

/**
 * The routes let in anyone who works with at least one source; the service narrows each job to
 * the sources the person's roles cover. This pins that table, so the screen and the API cannot
 * disagree about who sees or changes what.
 */
const SOURCE_ROLES: Record<FailedJobSource, { read: UserStaffRole[]; act: UserStaffRole[] }> = {
  background_jobs: { read: ["administrator", "read_only"], act: ["administrator"] },
  "integrations.xero": {
    read: ["administrator", "finance", "read_only"],
    act: ["administrator", "finance"],
  },
  "integrations.zoho": { read: ["administrator", "read_only"], act: ["administrator"] },
  // Handled on Finance › Accounting, with that page's finance permissions.
  "integrations.books": { read: ["administrator", "finance"], act: ["administrator", "finance"] },
  "integrations.other": { read: ["administrator", "read_only"], act: ["administrator"] },
};

describe("failed jobs per-source access", () => {
  for (const [source, expected] of Object.entries(SOURCE_ROLES) as [
    FailedJobSource,
    (typeof SOURCE_ROLES)[FailedJobSource],
  ][]) {
    it(`${source}: reads and acts for exactly the documented roles`, () => {
      const holding = (mode: "read" | "act") =>
        userStaffRoles.filter((role) =>
          userHasAccessTo("staff" as UserRole, [role], FAILED_JOB_SOURCE_ACCESS[source][mode]),
        );
      expect(holding("read")).toEqual(expected.read);
      expect(holding("act")).toEqual(expected.act);
    });
  }

  it("keeps the engineers' delivery routes on the background jobs read rule", () => {
    expect(FAILED_JOB_SOURCE_ACCESS.background_jobs.read).toBe(FAILED_JOBS_READ_ACCESS);
  });
});

describe("payment capture and refund gate", () => {
  function paymentApp(staffRoles: StaffRoles | undefined) {
    const app = new Hono<{
      Variables: { userRole?: string; userStaffRoles?: StaffRoles | undefined };
    }>();
    app.use("*", async (c, next) => {
      c.set("userRole", "staff");
      c.set("userStaffRoles", staffRoles);
      await next();
    });
    app.post("/payments/:id/refund", requirePlatformFinanceWrite, (c) => c.json({ ok: true }));
    return app;
  }

  it.each(userStaffRoles)("%s: the gate answers as PAYMENT_WRITE_ACCESS says", async (role) => {
    const res = await paymentApp([role]).request("/payments/pay-1/refund", { method: "POST" });
    expect(res.status === 200).toBe(
      userHasAccessTo("staff" as UserRole, [role], PAYMENT_WRITE_ACCESS),
    );
  });

  it("allows finance, who the finance screens are built for", async () => {
    const res = await paymentApp(["finance"]).request("/payments/pay-1/refund", {
      method: "POST",
    });
    expect(res.status).toBe(200);
  });
});
