import type { StaffRoles } from "@auction/types";
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { createDangerousStaffActionGate } from "../middleware/dangerous-staff-action-gate.js";
import type { IAdminStripeConnectApplicationService } from "../services/interfaces/admin-routes.js";
import { attachAdminStripeConnectRoutes } from "./admin-stripe-connect.routes.js";

const entityId = "11111111-1111-4111-8111-111111111111";
const web = "https://bid.example.test";
const body = JSON.stringify({ returnUrl: `${web}/done`, refreshUrl: `${web}/retry` });

function mount(staffRoles: StaffRoles | undefined, role = "staff") {
  const service = {
    webOrigin: web,
    createOnboardingLink: vi.fn().mockResolvedValue({ url: `${web}/link` }),
    syncAccountFromStripe: vi.fn().mockResolvedValue({ status: "ok" }),
  } as unknown as IAdminStripeConnectApplicationService;
  const platform = new Hono<{
    Variables: { userId?: string; userRole?: string; userStaffRoles?: StaffRoles | undefined };
  }>();
  platform.use("*", async (c, next) => {
    c.set("userId", "u1");
    c.set("userRole", role);
    c.set("userStaffRoles", staffRoles);
    await next();
  });
  attachAdminStripeConnectRoutes(platform as never, service, false);
  return { app: platform, service };
}

const link = (app: Hono<never>) =>
  app.request(`/legal-entities/${entityId}/stripe-connect/onboarding-link`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });
const sync = (app: Hono<never>) =>
  app.request(`/legal-entities/${entityId}/stripe-connect/sync`, { method: "POST" });

describe("admin Stripe Connect routes", () => {
  it.each([["read_only"], ["saleroom_clerk"], ["fulfilment"], ["client_services"]])(
    "refuses a %s staff member",
    async (staffRole) => {
      const { app, service } = mount([staffRole] as StaffRoles);
      expect((await link(app as never)).status).toBe(403);
      expect((await sync(app as never)).status).toBe(403);
      expect(service.createOnboardingLink).not.toHaveBeenCalled();
      expect(service.syncAccountFromStripe).not.toHaveBeenCalled();
    },
  );

  it("refuses someone with no staff role", async () => {
    const { app, service } = mount([], "client");
    expect((await link(app as never)).status).toBe(403);
    expect((await sync(app as never)).status).toBe(403);
    expect(service.createOnboardingLink).not.toHaveBeenCalled();
    expect(service.syncAccountFromStripe).not.toHaveBeenCalled();
  });

  it.each([["finance"], ["administrator"]])("allows %s", async (staffRole) => {
    const { app, service } = mount([staffRole] as StaffRoles);
    expect((await link(app as never)).status).toBe(200);
    expect(service.createOnboardingLink).toHaveBeenCalledOnce();
    expect(service.createOnboardingLink).toHaveBeenCalledWith(
      "u1",
      entityId,
      `${web}/done`,
      `${web}/retry`,
    );
    expect((await sync(app as never)).status).toBe(200);
    expect(service.syncAccountFromStripe).toHaveBeenCalledWith("u1", entityId);
  });
});

describe("admin Stripe Connect routes need a recent sign-in", () => {
  /** The real gate, mounted the way the /admin app mounts it. */
  function mountGated(recent: boolean) {
    const { app: inner, service } = mount(["finance"] as StaffRoles);
    const app = new Hono<{
      Variables: { userId?: string; userRole?: string; userStaffRoles?: StaffRoles };
    }>();
    app.use("*", async (c, next) => {
      c.set("userId", "u1");
      c.set("userRole", "staff");
      c.set("userStaffRoles", ["finance"] as StaffRoles);
      await next();
    });
    app.use(
      "*",
      createDangerousStaffActionGate(async (c, next) =>
        recent ? next() : c.json({ code: "step_up_required" }, 403),
      ) as never,
    );
    app.route("/admin", inner as never);
    return { app, service };
  }
  const post = (app: { request: Hono["request"] }, path: string, withBody: boolean) =>
    app.request(`/admin/legal-entities/${entityId}/stripe-connect/${path}`, {
      method: "POST",
      ...(withBody ? { headers: { "content-type": "application/json" }, body } : {}),
    });

  it("refuses a stale sign-in on the onboarding link and on sync", async () => {
    const { app, service } = mountGated(false);
    expect((await post(app, "onboarding-link", true)).status).toBe(403);
    expect((await post(app, "sync", false)).status).toBe(403);
    expect(service.createOnboardingLink).not.toHaveBeenCalled();
    expect(service.syncAccountFromStripe).not.toHaveBeenCalled();
  });

  it("allows a recent sign-in", async () => {
    const { app, service } = mountGated(true);
    expect((await post(app, "onboarding-link", true)).status).toBe(200);
    expect(service.createOnboardingLink).toHaveBeenCalledOnce();
  });
});
