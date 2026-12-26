import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import type { Container } from "../../container.js";
import { CompositeErrorClassifier } from "../../infrastructure/composite-error.classifier.js";
import { JsonErrorResponseBuilder } from "../../infrastructure/json-error-response.builder.js";
import { AdminUserService } from "../../services/admin-user.service.js";
import { AdminUserApplicationService } from "../../services/admin/admin-user-application.service.js";
import { ErrorHandlerService } from "../../services/error-handler.service.js";
import type { IAuthenticator } from "../../services/interfaces/authenticator.js";
import { InMemoryIdempotencyStore, stubStepUpGuard } from "../../testing/staff-mutation-guards.js";
import { createAdminRoutes } from "../admin.js";

const staffUserId = "staff-user-id";

function createUsersListContainer(getPage: ReturnType<typeof vi.fn>) {
  return {
    env: { LOG_LEVEL: "silent", NODE_ENV: "test" } as never,
    admin: {
      requestLifecycle: {
        isSuspended: vi.fn().mockResolvedValue(false),
        reconcileAdminRequestCookie: vi.fn().mockResolvedValue(undefined),
      },
      users: { getPage },
    },
  } as unknown as Container;
}

describe("admin users routes — list page", () => {
  it("returns paginated rows with summary meta", async () => {
    const getPage = vi.fn().mockResolvedValue({
      rows: [{ id: "u1", email: "alice@example.com", name: "Alice" }],
      total: 1,
      offset: 0,
      limit: 25,
      summary: {
        total: 1,
        active: 1,
        suspended: 0,
        emailVerified: 1,
        kycVerified: 0,
        byStaffRole: {},
      },
    });
    const container = createUsersListContainer(getPage);
    const authenticator: IAuthenticator = {
      getSessionUser: vi.fn().mockResolvedValue({
        id: staffUserId,
        role: "staff",
        staffRoles: ["administrator"],
        scopes: ["bid.read"],
      }),
    };
    const app = new Hono();
    app.route("/admin", createAdminRoutes(container, authenticator));

    const res = await app.request("http://test/admin/users?limit=25&offset=0");

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: unknown[];
      meta: {
        total: number;
        limit: number;
        offset: number;
        summary: { active: number; kycVerified: number };
      };
    };
    expect(body.data).toHaveLength(1);
    expect(body.meta.total).toBe(1);
    expect(body.meta.limit).toBe(25);
    expect(body.meta.offset).toBe(0);
    expect(body.meta.summary.active).toBe(1);
    expect(body.meta.summary.kycVerified).toBe(0);
    expect(getPage).toHaveBeenCalledOnce();
  });
});

describe("admin users routes — set role", () => {
  function setRoleApp(setRole: ReturnType<typeof vi.fn>) {
    const container = {
      env: { LOG_LEVEL: "silent", NODE_ENV: "test" } as never,
      admin: {
        requestLifecycle: {
          isSuspended: vi.fn().mockResolvedValue(false),
          reconcileAdminRequestCookie: vi.fn().mockResolvedValue(undefined),
        },
        users: { setRole },
        stepUp: stubStepUpGuard(true),
        idempotencyStore: new InMemoryIdempotencyStore(),
      },
    } as unknown as Container;
    const authenticator: IAuthenticator = {
      getSessionUser: vi.fn().mockResolvedValue({
        id: staffUserId,
        role: "staff",
        staffRoles: ["administrator"],
        scopes: ["bid.read", "bid.write"],
        identitySessionId: "session-1",
      }),
    };
    const app = new Hono();
    app.route("/admin", createAdminRoutes(container, authenticator));
    return app;
  }

  const patch = (path: string) => ({
    method: "PATCH",
    headers: { "content-type": "application/json", origin: "http://test" },
    body: JSON.stringify({ role: "staff", staffRole: "read_only" }),
    path,
  });

  it("changes a user's role at PATCH /admin/users/:userId/role", async () => {
    const setRole = vi.fn().mockResolvedValue({ ok: true });
    const { path, ...init } = patch("/admin/users/target-user/role");
    const res = await setRoleApp(setRole).request(`http://test${path}`, init);

    expect(res.status).toBe(200);
    expect(setRole).toHaveBeenCalledWith(
      "staff",
      staffUserId,
      "target-user",
      "staff",
      ["administrator"],
      "read_only",
    );
  });

  it("does not change roles through the source-of-funds path", async () => {
    const setRole = vi.fn().mockResolvedValue({ ok: true });
    const { path, ...init } = patch("/admin/users/target-user/source-of-funds");
    await setRoleApp(setRole).request(`http://test${path}`, init);

    expect(setRole).not.toHaveBeenCalled();
  });
});

describe("admin users routes — suspending a LAX Admin-only account", () => {
  function suspensionApp(actorStaffRoles: string[]) {
    const reader = {
      getByIds: vi.fn(async (ids: string[]) =>
        ids.map((id) => ({ id, role: "client", staffRoles: [] })),
      ),
    };
    const suspender = {
      suspendMany: vi.fn().mockResolvedValue(undefined),
      unsuspendMany: vi.fn().mockResolvedValue(undefined),
    };
    const adminUsers = new AdminUserService(
      reader as never,
      { setAccess: vi.fn() },
      suspender as never,
      {} as never,
      {} as never,
      { holdingAnyCurrent: vi.fn(async (ids: readonly string[]) => new Set(ids)) },
    );
    const container = {
      env: { LOG_LEVEL: "silent", NODE_ENV: "test" } as never,
      admin: {
        requestLifecycle: {
          isSuspended: vi.fn().mockResolvedValue(false),
          reconcileAdminRequestCookie: vi.fn().mockResolvedValue(undefined),
        },
        users: new AdminUserApplicationService(adminUsers, {} as never, {} as never, {} as never),
        stepUp: stubStepUpGuard(true),
        idempotencyStore: new InMemoryIdempotencyStore(),
      },
    } as unknown as Container;
    const authenticator: IAuthenticator = {
      getSessionUser: vi.fn().mockResolvedValue({
        id: staffUserId,
        role: "staff",
        staffRoles: actorStaffRoles,
        scopes: ["bid.read", "bid.write"],
        identitySessionId: "session-1",
      }),
    };
    const app = new Hono();
    app.onError((err, c) =>
      new ErrorHandlerService(
        new CompositeErrorClassifier(),
        { log: vi.fn() },
        { report: vi.fn() },
        new JsonErrorResponseBuilder(),
      ).handle(err, c),
    );
    app.route("/admin", createAdminRoutes(container, authenticator));
    return { app, suspender };
  }

  const post = (path: string, body: unknown) => ({
    path,
    init: {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://test" },
      body: JSON.stringify(body),
    },
  });
  const reason = "Repeated chargebacks and a failed identity check.";

  it("refuses client services with 403 and suspends nobody", async () => {
    const { app, suspender } = suspensionApp(["client_services"]);
    const { path, init } = post("/admin/users/lax-user/suspend", { reason });

    const res = await app.request(`http://test${path}`, init);

    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({
      error: "Only a platform admin can suspend or restore a staff account",
    });
    expect(suspender.suspendMany).not.toHaveBeenCalled();
  });

  it("lets an administrator suspend it", async () => {
    const { app, suspender } = suspensionApp(["administrator"]);
    const { path, init } = post("/admin/users/lax-user/suspend", { reason });

    const res = await app.request(`http://test${path}`, init);

    expect(res.status).toBe(200);
    expect(suspender.suspendMany).toHaveBeenCalledOnce();
  });
});

describe("admin users routes — LAX Auctions", () => {
  function appFor(staffRoles: string[], services: Record<string, unknown>) {
    const container = {
      env: { LOG_LEVEL: "silent", NODE_ENV: "test" } as never,
      admin: {
        requestLifecycle: {
          isSuspended: vi.fn().mockResolvedValue(false),
          reconcileAdminRequestCookie: vi.fn().mockResolvedValue(undefined),
        },
        ...services,
      },
    } as unknown as Container;
    const authenticator: IAuthenticator = {
      getSessionUser: vi.fn().mockResolvedValue({
        id: staffUserId,
        role: "staff",
        staffRoles,
        scopes: ["bid.read"],
      }),
    };
    const app = new Hono();
    app.route("/admin", createAdminRoutes(container, authenticator));
    return app;
  }

  const summary = {
    recordingStarted: true,
    recordedFrom: "2027-01-11T09:00:00.000Z",
    weekStart: "2027-02-22",
    monthStart: "2027-02-01",
    joined: { week: 4, month: 23 },
    existing: { week: 6, month: 31 },
  };

  it.each(["administrator", "client_services"])("gives the summary to %s", async (role) => {
    const getSummary = vi.fn().mockResolvedValue(summary);
    const res = await appFor([role], { laxAuctionsSummary: { getSummary } }).request(
      "http://test/admin/clients/lax-auctions-summary",
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(await res.json()).toEqual({ data: summary });
    expect(getSummary).toHaveBeenCalledOnce();
  });

  it.each(["fulfilment", "sales_manager", "saleroom_clerk", "cataloguer", "finance", "read_only"])(
    "refuses the summary to %s, who cannot open Clients",
    async (role) => {
      const getSummary = vi.fn().mockResolvedValue(summary);
      const res = await appFor([role], { laxAuctionsSummary: { getSummary } }).request(
        "http://test/admin/clients/lax-auctions-summary",
      );

      expect(res.status).toBeGreaterThanOrEqual(401);
      expect(res.status).toBeLessThan(500);
      expect(getSummary).not.toHaveBeenCalled();
    },
  );

  describe("user detail carries the recording start", () => {
    const row = { id: "u1", email: "client@example.com", name: "Client" };

    it.each(["administrator", "client_services"])(
      "adds laxAuctionsRecordedFrom for %s",
      async (role) => {
        const getById = vi.fn().mockResolvedValue(row);
        const getRecording = vi
          .fn()
          .mockReturnValue({ recordingStarted: true, recordedFrom: "2027-01-11T09:00:00.000Z" });
        const getSummary = vi.fn();
        const res = await appFor([role], {
          users: { getById },
          laxAuctionsSummary: { getSummary, getRecording },
        }).request("http://test/admin/users/u1");

        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({
          data: { ...row, laxAuctionsRecordedFrom: "2027-01-11T09:00:00.000Z" },
        });
        expect(getSummary).not.toHaveBeenCalled();
      },
    );

    it("sends null before recording has started", async () => {
      const res = await appFor(["client_services"], {
        users: { getById: vi.fn().mockResolvedValue(row) },
        laxAuctionsSummary: {
          getSummary: vi.fn(),
          getRecording: vi.fn().mockReturnValue({ recordingStarted: false }),
        },
      }).request("http://test/admin/users/u1");

      expect(await res.json()).toEqual({ data: { ...row, laxAuctionsRecordedFrom: null } });
    });

    it.each([
      "fulfilment",
      "sales_manager",
      "saleroom_clerk",
      "cataloguer",
      "finance",
      "read_only",
    ])("refuses %s, who cannot open Clients, and reads nothing", async (role) => {
      const getById = vi.fn().mockResolvedValue(row);
      const getRecording = vi
        .fn()
        .mockReturnValue({ recordingStarted: true, recordedFrom: "2027-01-11T09:00:00.000Z" });
      const res = await appFor([role], {
        users: { getById },
        laxAuctionsSummary: { getSummary: vi.fn(), getRecording },
      }).request("http://test/admin/users/u1");

      expect(res.status).toBeGreaterThanOrEqual(401);
      expect(res.status).toBeLessThan(500);
      expect(getById).not.toHaveBeenCalled();
      expect(getRecording).not.toHaveBeenCalled();
    });
  });

  it("answers that recording has not started", async () => {
    const getSummary = vi.fn().mockResolvedValue({ recordingStarted: false });
    const res = await appFor(["client_services"], {
      laxAuctionsSummary: { getSummary },
    }).request("http://test/admin/clients/lax-auctions-summary");

    expect(await res.json()).toEqual({ data: { recordingStarted: false } });
  });

  describe("recording read", () => {
    const url = "http://test/admin/clients/lax-auctions-recording";
    const started = { recordingStarted: true, recordedFrom: "2027-01-11T09:00:00.000Z" };

    it.each(["administrator", "client_services"])("gives the start date to %s", async (role) => {
      const getRecording = vi.fn().mockReturnValue(started);
      const getSummary = vi.fn();
      const res = await appFor([role], {
        laxAuctionsSummary: { getRecording, getSummary },
      }).request(url);

      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(await res.json()).toEqual({ data: started });
      expect(getSummary).not.toHaveBeenCalled();
    });

    it("answers that recording has not started", async () => {
      const getRecording = vi.fn().mockReturnValue({ recordingStarted: false });
      const res = await appFor(["client_services"], {
        laxAuctionsSummary: { getRecording },
      }).request(url);

      expect(await res.json()).toEqual({ data: { recordingStarted: false } });
    });

    it.each([
      "fulfilment",
      "sales_manager",
      "saleroom_clerk",
      "cataloguer",
      "finance",
      "read_only",
    ])("refuses %s, who cannot open Clients", async (role) => {
      const getRecording = vi.fn().mockReturnValue(started);
      const res = await appFor([role], { laxAuctionsSummary: { getRecording } }).request(url);

      expect(res.status).toBeGreaterThanOrEqual(401);
      expect(res.status).toBeLessThan(500);
      expect(getRecording).not.toHaveBeenCalled();
    });
  });

  it("passes the list's LAX Auctions filters, range and sort to the page read", async () => {
    const getPage = vi.fn().mockResolvedValue({
      rows: [],
      total: 0,
      offset: 0,
      limit: 25,
      summary: {},
    });
    const res = await appFor(["client_services"], { users: { getPage } }).request(
      "http://test/admin/users?laxAuctions=existing&laxFirstFrom=2027-02-22&laxFirstTo=2027-02-28&sort=lax_first_desc",
    );

    expect(res.status).toBe(200);
    expect(getPage).toHaveBeenCalledWith(
      "staff",
      ["client_services"],
      expect.objectContaining({
        laxAuctions: "existing",
        sort: "lax_first_desc",
        laxFirstFrom: new Date("2027-02-22T00:00:00.000Z"),
        laxFirstToExclusive: new Date("2027-03-01T00:00:00.000Z"),
      }),
    );
  });

  it("refuses the list filters to a role that cannot open Clients", async () => {
    const getPage = vi.fn();
    const res = await appFor(["fulfilment"], { users: { getPage } }).request(
      "http://test/admin/users?laxAuctions=joined",
    );

    expect(res.status).toBeGreaterThanOrEqual(401);
    expect(getPage).not.toHaveBeenCalled();
  });

  it("rejects an unknown filter value", async () => {
    const getPage = vi.fn();
    const res = await appFor(["administrator"], { users: { getPage } }).request(
      "http://test/admin/users?laxAuctions=maybe",
    );

    expect(res.status).toBe(400);
    expect(getPage).not.toHaveBeenCalled();
  });
});
