import { ZohoBooksTokenSealer } from "@auction/accounting-zoho-books";
import {
  FakeClock,
  FakeZohoAccountsHost,
  RecordingLogger,
  TEST_CLIENT_SECRET,
  TEST_DEK_KEY,
  testConfig,
} from "@auction/accounting-zoho-books/testing";
import {
  ZohoBooksConnectService,
  type ZohoConnectIntent,
  type ZohoConnectionRecord,
  type ZohoConnectionRegistry,
  type ZohoConnectionSummary,
  type ZohoOAuthStateStore,
} from "@auction/finance-runtime";
import type { StaffRoles } from "@auction/types";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { requireFinanceAccess } from "../middleware/require-capability.js";
import { AdminBooksConnectionApplicationService } from "../services/admin/admin-books-connection-application.service.js";
import { attachBooksAdminRoutes } from "./books-admin.js";

const REDIRECT_URI = "https://test.lax.example/admin/finance/accounting/books-callback";
const BID_ORG = "20121345788";
const ART_ORG = "20111816759";
const BID = "london_auction_xchange";
const ART = "london_art_exchange";
const BASE = "/finance/integrations/books";

class Registry implements ZohoConnectionRegistry {
  readonly records = new Map<string, ZohoConnectionRecord>();
  async connect(record: ZohoConnectionRecord) {
    this.records.set(record.organizationId, record);
  }
  async list(): Promise<readonly ZohoConnectionSummary[]> {
    return [...this.records.values()].map((r) => ({
      organizationId: r.organizationId,
      organizationName: r.organizationName,
      legalEntity: r.legalEntity,
      connectedByUserId: r.connectedByUserId,
      connectedAt: new Date("2026-12-01T10:00:00.000Z"),
      lastRefreshedAt: null,
      status: "healthy" as const,
      lastRefreshErrorCode: null,
    }));
  }
  async disconnect(organizationId: string) {
    return this.records.delete(organizationId);
  }
}

class States implements ZohoOAuthStateStore {
  private readonly entries = new Map<string, ZohoConnectIntent>();
  async put(state: string, intent: ZohoConnectIntent) {
    this.entries.set(state, intent);
  }
  async take(state: string) {
    const intent = this.entries.get(state) ?? null;
    this.entries.delete(state);
    return intent;
  }
}

function mount(options: { staffRoles?: StaffRoles; appEnv?: string; configured?: boolean } = {}) {
  const config = testConfig();
  const zoho = new FakeZohoAccountsHost({
    clientId: config.clientId,
    clientSecret: TEST_CLIENT_SECRET,
    redirectUri: REDIRECT_URI,
    organisations: [
      { organization_id: BID_ORG, name: "Test Bid Organisation" },
      { organization_id: ART_ORG, name: "Protected Art Organisation" },
    ],
  });
  const registry = new Registry();
  const logger = new RecordingLogger();
  const connect =
    options.configured === false
      ? null
      : new ZohoBooksConnectService({
          config,
          redirectUri: REDIRECT_URI,
          appEnv: options.appEnv ?? "test",
          sealer: ZohoBooksTokenSealer.fromKey(TEST_DEK_KEY),
          transport: zoho,
          clock: new FakeClock(),
          states: new States(),
          registry,
          logger,
        });
  const books = new AdminBooksConnectionApplicationService(connect, registry, {
    findById: async (id: string) => ({ id, name: "Fran Finance" }) as never,
  });

  const app = new Hono<{
    Variables: { userId?: string; userRole?: string; userStaffRoles?: StaffRoles | undefined };
  }>();
  app.use("*", async (c, next) => {
    c.set("userId", "staff-1");
    c.set("userRole", "staff");
    c.set("userStaffRoles", options.staffRoles ?? (["finance"] as StaffRoles));
    await next();
  });
  // Mounted as /admin mounts the finance shell: the finance capability first, step-up from the gate.
  app.use("/finance/*", requireFinanceAccess);
  const stepUp = async (_c: unknown, next: () => Promise<void>) => next();
  attachBooksAdminRoutes(app as never, { books }, stepUp as never);
  return { app, zoho, registry, logger };
}

const get = (app: Hono<never>, path: string) => app.request(`${BASE}${path}`);
const post = (app: Hono<never>, path: string, body: unknown) =>
  app.request(`${BASE}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

describe("Books connection routes", () => {
  it("connects an organisation end to end, and the status then shows it without any token", async () => {
    const { app, zoho, registry, logger } = mount();
    const consent = await get(
      app as never,
      `/oauth/consent-url?organizationId=${BID_ORG}&entity=${BID}`,
    );
    expect(consent.status).toBe(200);
    const { url } = ((await consent.json()) as { data: { url: string } }).data;
    expect(new URL(url).origin).toBe("https://accounts.zoho.eu");
    const state = new URL(url).searchParams.get("state") ?? "";
    const code = zoho.grantCode();

    const done = await post(app as never, "/oauth/complete", { state, code });
    expect(done.status).toBe(200);
    const doneText = await done.text();
    expect(JSON.parse(doneText)).toEqual({
      ok: true,
      data: { organizationId: BID_ORG, organizationName: "Test Bid Organisation" },
    });

    const status = await get(app as never, "/status");
    const body = (await status.json()) as { data: unknown };
    expect(body.data).toEqual({
      configured: true,
      connections: [
        {
          organizationId: BID_ORG,
          organizationName: "Test Bid Organisation",
          legalEntity: BID,
          connectedBy: { id: "staff-1", name: "Fran Finance" },
          connectedAt: "2026-12-01T10:00:00.000Z",
          lastRefreshedAt: null,
          status: "healthy",
          lastRefreshErrorCode: null,
        },
      ],
    });

    // No response and no log line carries a token, the code, the state or a key.
    const sealed = registry.records.get(BID_ORG)?.refreshTokenSealed ?? "";
    const everything = JSON.stringify([doneText, body, logger.entries, url]);
    for (const secret of [
      ...zoho.issuedAccessTokens,
      ...zoho.issuedRefreshTokens,
      code,
      sealed,
      TEST_CLIENT_SECRET,
      TEST_DEK_KEY,
    ]) {
      expect(everything).not.toContain(secret);
    }
    expect(sealed.startsWith("v1:")).toBe(true);
  });

  it("answers a replayed state, a bad code and a missing body with a fixed code", async () => {
    const { app, zoho } = mount();
    const consent = await get(
      app as never,
      `/oauth/consent-url?organizationId=${BID_ORG}&entity=${BID}`,
    );
    const state =
      new URL(((await consent.json()) as { data: { url: string } }).data.url).searchParams.get(
        "state",
      ) ?? "";
    const bad = await post(app as never, "/oauth/complete", { state, code: "1000.bad.code" });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ error: "authorisation_refused" });
    const replay = await post(app as never, "/oauth/complete", { state, code: zoho.grantCode() });
    expect(replay.status).toBe(400);
    expect(await replay.json()).toEqual({ error: "invalid_state" });
    expect((await post(app as never, "/oauth/complete", {})).status).toBe(400);
  });

  it.each([
    ["test", ART],
    ["test", BID],
    ["development", ART],
    ["production", BID],
  ])("refuses the Art organisation on %s under %s", async (appEnv, entity) => {
    const { app, zoho } = mount({ appEnv });
    const res = await get(
      app as never,
      `/oauth/consent-url?organizationId=${ART_ORG}&entity=${entity}`,
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "protected_organization" });
    expect(zoho.requests).toHaveLength(0);
  });

  it("accepts the Art organisation in production under London Art Exchange", async () => {
    const { app } = mount({ appEnv: "production" });
    const res = await get(
      app as never,
      `/oauth/consent-url?organizationId=${ART_ORG}&entity=${ART}`,
    );
    expect(res.status).toBe(200);
  });

  it("disconnects, and then the status shows nothing connected", async () => {
    const { app, zoho } = mount();
    const consent = await get(
      app as never,
      `/oauth/consent-url?organizationId=${BID_ORG}&entity=${BID}`,
    );
    const state =
      new URL(((await consent.json()) as { data: { url: string } }).data.url).searchParams.get(
        "state",
      ) ?? "";
    await post(app as never, "/oauth/complete", { state, code: zoho.grantCode() });
    expect((await post(app as never, "/disconnect", { organizationId: BID_ORG })).status).toBe(200);
    const status = (await (await get(app as never, "/status")).json()) as {
      data: { connections: unknown[] };
    };
    expect(status.data.connections).toEqual([]);
  });

  it("says Books sign-in is not set up, and refuses to connect, when it is not configured", async () => {
    const { app } = mount({ configured: false });
    const status = (await (await get(app as never, "/status")).json()) as {
      data: { configured: boolean };
    };
    expect(status.data.configured).toBe(false);
    const res = await get(
      app as never,
      `/oauth/consent-url?organizationId=${BID_ORG}&entity=${BID}`,
    );
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "not_configured" });
  });

  it.each([["read_only"], ["saleroom_clerk"], ["fulfilment"], ["client_services"]])(
    "refuses a %s staff member everywhere",
    async (staffRole) => {
      const { app, zoho, registry } = mount({ staffRoles: [staffRole] as StaffRoles });
      expect((await get(app as never, "/status")).status).toBe(403);
      expect(
        (await get(app as never, `/oauth/consent-url?organizationId=${BID_ORG}&entity=${BID}`))
          .status,
      ).toBe(403);
      expect(
        (await post(app as never, "/oauth/complete", { state: "x", code: zoho.grantCode() }))
          .status,
      ).toBe(403);
      expect((await post(app as never, "/disconnect", { organizationId: BID_ORG })).status).toBe(
        403,
      );
      expect(registry.records.size).toBe(0);
    },
  );
});
