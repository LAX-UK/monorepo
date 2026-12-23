import { type StaffRoles, normalizeStaffRoles } from "@auction/types";
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { AdminTwoFactorResetService } from "../../services/admin/admin-two-factor-reset.service.js";
import { createTestStaffGuards } from "../../testing/staff-mutation-guards.js";
import type { AdminHono } from "./_shared.js";
import { attachAdminTwoFactorResetRoutes } from "./two-factor-reset.routes.js";

const TARGET_ID = "6d1f0a52-8b3c-4e97-a4d6-2c9e7b1f5a08";
const ACTOR_ID = "b2e48c7a-1f09-4d35-8a6e-5d3c9f7e2b14";
const REASON = "Customer lost phone and backup codes; identity checked by video call.";

/** The platform shell authenticates upstream; here a stub supplies the identity. */
function setup(session: { role: string; staffRoles: StaffRoles | undefined }, recent = true) {
  const reset = vi.fn().mockResolvedValue({
    match: (ok: () => unknown) => ok(),
  });
  const platform: AdminHono = new Hono();
  platform.use("*", async (c, next) => {
    c.set("userId", ACTOR_ID);
    c.set("userRole", session.role);
    c.set("userStaffRoles", session.staffRoles);
    c.set("identitySessionId", "session-1");
    await next();
  });
  attachAdminTwoFactorResetRoutes(platform, { reset }, createTestStaffGuards({ recent }));
  const app = new Hono();
  app.route("/admin", platform);
  const post = (body: unknown) =>
    app.request(`http://test/admin/users/${TARGET_ID}/two-factor/reset`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  return { post, reset };
}

describe("POST /admin/users/:userId/two-factor/reset", () => {
  it.each([
    ["administrator", "administrator"],
    ["client services", "client_services"],
  ])("lets a %s reset and passes the actor, target and reason on", async (_label, staffRole) => {
    const { post, reset } = setup({ role: "staff", staffRoles: normalizeStaffRoles([staffRole]) });

    const res = await post({ reason: REASON });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(reset).toHaveBeenCalledWith(
      { userId: ACTOR_ID, role: "staff", staffRoles: normalizeStaffRoles([staffRole]) },
      TARGET_ID,
      REASON,
    );
  });

  it.each([
    ["fulfilment", "fulfilment"],
    ["finance", "finance"],
    ["read-only", "read_only"],
    ["compliance", "compliance"],
  ])("refuses a %s", async (_label, staffRole) => {
    const { post, reset } = setup({ role: "staff", staffRoles: normalizeStaffRoles([staffRole]) });

    const res = await post({ reason: REASON });

    expect(res.status).toBe(403);
    expect(reset).not.toHaveBeenCalled();
  });

  it("refuses a customer", async () => {
    const { post, reset } = setup({ role: "client", staffRoles: [] });

    const res = await post({ reason: REASON });

    expect(res.status).toBe(403);
    expect(reset).not.toHaveBeenCalled();
  });

  it.each([
    ["no reason", {}],
    ["a blank reason", { reason: "   " }],
    ["a one-word reason", { reason: "lost" }],
    ["an over-long reason", { reason: "x".repeat(501) }],
  ])("rejects %s", async (_label, body) => {
    const { post, reset } = setup({ role: "staff", staffRoles: ["administrator"] });

    const res = await post(body);

    expect(res.status).toBe(400);
    expect(reset).not.toHaveBeenCalled();
  });

  it("asks for a fresh sign-in before resetting, and does not reset", async () => {
    const { post, reset } = setup({ role: "staff", staffRoles: ["administrator"] }, false);

    const res = await post({ reason: REASON });

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: "Recent sign-in required",
      code: "step_up_required",
    });
    expect(reset).not.toHaveBeenCalled();
  });

  it("answers a person without the capability with forbidden, not a sign-in prompt", async () => {
    const { post } = setup({ role: "staff", staffRoles: ["finance"] }, false);

    const res = await post({ reason: REASON });

    expect(res.status).toBe(403);
    expect((await res.json()) as { code?: string }).not.toMatchObject({ code: "step_up_required" });
  });
});

/** The real service behind the real route and guards: only the data it reads is stood in for. */
describe("POST /admin/users/:userId/two-factor/reset on a LAX-Admin-only account", () => {
  function realService(staffRole: string) {
    const identity = { resetTwoFactor: vi.fn().mockResolvedValue(undefined) };
    const audit = { publish: vi.fn().mockResolvedValue(undefined) };
    const service = new AdminTwoFactorResetService({
      identity,
      // Bid reads the account as a client: it holds only a LAX Admin role.
      users: { getById: vi.fn().mockResolvedValue({ id: TARGET_ID, role: "client" }) } as never,
      laxAdminRoles: { holdsAnyCurrent: vi.fn().mockResolvedValue(true) },
      audit,
    });
    const platform: AdminHono = new Hono();
    platform.use("*", async (c, next) => {
      c.set("userId", ACTOR_ID);
      c.set("userRole", "staff");
      c.set("userStaffRoles", normalizeStaffRoles([staffRole]));
      c.set("identitySessionId", "session-1");
      await next();
    });
    attachAdminTwoFactorResetRoutes(platform, service, createTestStaffGuards({ recent: true }));
    const app = new Hono();
    app.route("/admin", platform);
    const post = () =>
      app.request(`http://test/admin/users/${TARGET_ID}/two-factor/reset`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reason: REASON }),
      });
    return { post, identity, audit };
  }

  it("refuses client services with 403 and touches neither the audit log nor Identity", async () => {
    const { post, identity, audit } = realService("client_services");

    const res = await post();

    expect(res.status).toBe(403);
    expect(identity.resetTwoFactor).not.toHaveBeenCalled();
    expect(audit.publish).not.toHaveBeenCalled();
  });

  it("lets an administrator reset it", async () => {
    const { post, identity } = realService("administrator");

    expect((await post()).status).toBe(200);
    expect(identity.resetTwoFactor).toHaveBeenCalledWith(TARGET_ID);
  });
});
