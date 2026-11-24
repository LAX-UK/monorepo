import type { StaffRoles } from "@auction/types";
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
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
    expect(service.createOnboardingLink).not.toHaveBeenCalled();
  });

  it.each([["finance"], ["administrator"]])("allows %s", async (staffRole) => {
    const { app, service } = mount([staffRole] as StaffRoles);
    expect((await link(app as never)).status).toBe(200);
    expect(service.createOnboardingLink).toHaveBeenCalledOnce();
  });
});
