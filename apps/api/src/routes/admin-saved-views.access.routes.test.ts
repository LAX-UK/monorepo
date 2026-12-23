import type { StaffRoles } from "@auction/types";
import { normalizeStaffRoles } from "@auction/types";
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import type { Container } from "../container.js";
import { AdminSavedViewService } from "../services/admin/admin-saved-view.service.js";
import type { IAuthenticator } from "../services/interfaces/authenticator.js";
import { InMemoryAdminSavedViewRepository } from "../testing/in-memory-admin-saved-view.repository.js";
import { createAdminRoutes } from "./admin.js";

type Session = { role: "staff" | "client"; staffRoles?: StaffRoles };

const finance: Session = { role: "staff", staffRoles: normalizeStaffRoles(["finance"]) };
const specialist: Session = { role: "staff", staffRoles: normalizeStaffRoles(["cataloguer"]) };
const client: Session = { role: "client" };
const noRoles: Session = { role: "staff", staffRoles: normalizeStaffRoles([]) };

/** The real admin router, so the shell gates in front of the saved-views routes are exercised. */
function setup(session: Session) {
  const savedViews = new AdminSavedViewService(new InMemoryAdminSavedViewRepository());
  const container = {
    env: { LOG_LEVEL: "silent", NODE_ENV: "test" } as never,
    admin: {
      requestLifecycle: {
        isSuspended: vi.fn().mockResolvedValue(false),
        reconcileAdminRequestCookie: vi.fn().mockResolvedValue(undefined),
      },
      savedViews,
    },
  } as unknown as Container;
  const authenticator: IAuthenticator = {
    getSessionUser: vi.fn().mockResolvedValue({
      id: "b2e48c7a-1f09-4d35-8a6e-5d3c9f7e2b14",
      ...session,
      scopes: ["bid.read", "bid.write"],
    }),
  };
  const app = new Hono();
  app.route("/admin", createAdminRoutes(container, authenticator));
  const call = (method: string, path: string, body?: unknown) =>
    app.request(`http://test/admin/saved-views${path}`, {
      method,
      headers: { "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  return { call };
}

const someId = "6d1f0a52-8b3c-4e97-a4d6-2c9e7b1f5a08";

describe("saved views through the admin router", () => {
  it("lets finance-only staff keep payments views", async () => {
    const { call } = setup(finance);
    expect((await call("GET", "?listKey=bid-admin.payments")).status).toBe(200);
    const created = await call("POST", "", {
      listKey: "bid-admin.payments",
      label: "Failed",
      query: "status=failed",
    });
    expect(created.status).toBe(201);
    const { data } = (await created.json()) as { data: { id: string } };
    expect(
      (await call("PUT", "/order", { listKey: "bid-admin.payments", ids: [data.id] })).status,
    ).toBe(200);
    expect((await call("PATCH", `/${data.id}`, { label: "Refused" })).status).toBe(200);
    expect((await call("DELETE", `/${data.id}`)).status).toBe(204);
  });

  it("keeps lots views away from finance-only staff", async () => {
    const { call } = setup(finance);
    expect((await call("GET", "?listKey=bid-admin.lots")).status).toBe(403);
  });

  it("keeps lots working and payments closed for a platform role", async () => {
    const { call } = setup(specialist);
    expect((await call("GET", "?listKey=bid-admin.lots")).status).toBe(200);
    expect((await call("GET", "?listKey=bid-admin.payments")).status).toBe(403);
  });

  it.each([
    ["a client", client],
    ["staff with no roles", noRoles],
  ])("refuses %s on every verb", async (_label, session) => {
    const { call } = setup(session);
    const results = await Promise.all([
      call("GET", "?listKey=bid-admin.payments"),
      call("POST", "", { listKey: "bid-admin.payments", label: "x", query: "" }),
      call("PUT", "/order", { listKey: "bid-admin.payments", ids: [] }),
      call("PATCH", `/${someId}`, { label: "x" }),
      call("DELETE", `/${someId}`),
    ]);
    expect(results.map((res) => res.status)).toEqual([403, 403, 403, 403, 403]);
  });
});
