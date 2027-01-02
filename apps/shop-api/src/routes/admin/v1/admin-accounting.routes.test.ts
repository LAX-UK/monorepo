import {
  type DocumentRecord,
  type Result,
  buildInvoice,
  laxReference,
  ok,
} from "@auction/accounting-domain";
import { verifyBearerToken } from "@auction/auth/token-verifier";
import { AccountingQueueService, SurfaceLegalEntityAccessPolicy } from "@auction/finance-runtime";
import { OIDC_ACR_SILVER } from "@auction/identity-contracts";
import type {
  AccountingQueueQuery,
  DocumentTransition,
  IAccountingDocumentBrowser,
  IAccountingDocumentTransitions,
  StoredAccountingDocument,
  TransitionCode,
} from "@auction/persistence/interfaces";
import { SHOP_API_ERROR_CODES, isStepUpPath } from "@auction/shop-contracts";
import { SHOP_STAFF_ROLES, type ShopStaffRole } from "@auction/shop-domain";
import { describe, expect, it, vi } from "vitest";

vi.mock("@auction/auth/token-verifier", () => ({
  verifyBearerToken: vi.fn(),
}));

const { setTag } = vi.hoisted(() => ({ setTag: vi.fn() }));
vi.mock("@auction/observability", async (original) => ({
  ...(await original<typeof import("@auction/observability")>()),
  Sentry: { getIsolationScope: () => ({ setTag }) },
}));

import { createShopApiApp } from "../../../app.js";
import { booksStatusOf } from "../../../application/accounting/lax-admin-accounting.js";
import { NO_BID_ACCOUNTING_FACTS } from "../../../infrastructure/accounting/lax-admin-accounting.js";
import { createMinimalShopApiTestDeps } from "../../../test-app-deps.js";
import { referenceOf } from "./admin-accounting.routes.js";

const TOKEN = "admin-token-placeholder-minimum-length";
const DOC_ID = "11111111-1111-4111-8111-111111111111";
const KEY = "accounting-key-0001";

const CAN_READ: ShopStaffRole[] = ["shop_admin", "finance", "read_only"];
const CAN_ACT: ShopStaffRole[] = ["shop_admin", "finance"];

const nowSeconds = () => Math.floor(Date.now() / 1000);

const emptyPage = {
  tab: "needs_person",
  reference: null,
  rows: [],
  total: 0,
  counts: { needs_person: 0, failed: 0, waiting: 0, issued: 0 },
  issuedToday: 0,
  lastSent: null,
  limit: 50,
  offset: 0,
  unreadable: 0,
  canAct: false,
  partFundedTransfers: [],
  unattributedRefunds: [],
};

async function buildApp(
  role: ShopStaffRole,
  options: { authTime?: number; queue?: Record<string, unknown> } = {},
) {
  vi.mocked(verifyBearerToken).mockResolvedValue({
    subject: `${role}-subject`,
    payload: {
      scope: "shop.admin",
      acr: OIDC_ACR_SILVER,
      auth_time: options.authTime ?? nowSeconds(),
    },
  } as never);
  const deps = createMinimalShopApiTestDeps({
    env: { ...createMinimalShopApiTestDeps().env, SHOP_ADMIN_ENABLED: true },
    staffReader: {
      findActiveByIdentitySubject: async (subject: string) => ({
        roles: [role],
        identitySubjectId: subject,
      }),
      brokerCanAccessClientParty: async () => false,
    },
  });
  const queue = {
    list: vi.fn(async () => emptyPage),
    tryAgain: vi.fn(async () => ({
      ok: true,
      value: { id: DOC_ID, reference: "LAX-SHOP-INV-01", outcome: "requeued" },
    })),
    release: vi.fn(async () => ({
      ok: true,
      value: { id: DOC_ID, reference: "LAX-SHOP-INV-01", outcome: "released", rebuilt: false },
    })),
    bookToday: vi.fn(async () => ({
      ok: true,
      value: {
        id: DOC_ID,
        reference: "LAX-SHOP-INV-01",
        outcome: "requeued",
        bookedOn: "2027-01-05",
      },
    })),
    ...options.queue,
  };
  const status = booksStatusOf([]);
  deps.admin.accountingQueue = queue as never;
  deps.admin.accountingBooksStatus = { read: vi.fn(async () => status) };
  const app = createShopApiApp({ deps, logger: false });
  await app.ready();
  return { app, queue, deps };
}

const headers = { authorization: `Bearer ${TOKEN}` };
const actHeaders = { ...headers, "idempotency-key": KEY };

describe("LAX Admin Accounting routes", () => {
  it.each(SHOP_STAFF_ROLES)("%s reads the list only with accounting.read", async (role) => {
    const { app, queue } = await buildApp(role);
    const res = await app.inject({ method: "GET", url: "/admin/v1/finance/accounting", headers });
    await app.close();
    expect(res.statusCode).toBe(CAN_READ.includes(role) ? 200 : 403);
    expect(queue.list).toHaveBeenCalledTimes(CAN_READ.includes(role) ? 1 : 0);
  });

  it("reads the Books connection with accounting.read, and refuses it without", async () => {
    const reader = await buildApp("read_only");
    const ok200 = await reader.app.inject({
      method: "GET",
      url: "/admin/v1/finance/accounting/books/status",
      headers,
    });
    await reader.app.close();
    expect(ok200.statusCode).toBe(200);
    expect(ok200.json()).toMatchObject({
      legalName: "London Art Exchange Ltd",
      state: "not_connected",
    });
    const other = await buildApp("operations");
    const refused = await other.app.inject({
      method: "GET",
      url: "/admin/v1/finance/accounting/books/status",
      headers,
    });
    await other.app.close();
    expect(refused.statusCode).toBe(403);
  });

  it("passes the tab, search and page to the service, and whether the person may act", async () => {
    const finance = await buildApp("finance");
    await finance.app.inject({
      method: "GET",
      url: "/admin/v1/finance/accounting?tab=failed&reference=LAX-SHOP-INV-01&limit=20&offset=40",
      headers,
    });
    expect(finance.queue.list).toHaveBeenCalledWith({
      tab: "failed",
      reference: "LAX-SHOP-INV-01",
      limit: 20,
      offset: 40,
      canAct: true,
    });
    await finance.app.close();
    const viewer = await buildApp("read_only");
    await viewer.app.inject({ method: "GET", url: "/admin/v1/finance/accounting", headers });
    expect(viewer.queue.list).toHaveBeenCalledWith(
      expect.objectContaining({ tab: "needs_person", reference: null, canAct: false }),
    );
    await viewer.app.close();
  });

  it("refuses a search that is not a LAX reference", async () => {
    const { app, queue } = await buildApp("finance");
    const res = await app.inject({
      method: "GET",
      url: "/admin/v1/finance/accounting?reference=not%20a%20reference",
      headers,
    });
    await app.close();
    expect(res.statusCode).toBe(400);
    expect(queue.list).not.toHaveBeenCalled();
  });

  it("never caches, and tags the company on Sentry", async () => {
    setTag.mockClear();
    const { app } = await buildApp("finance");
    const res = await app.inject({ method: "GET", url: "/admin/v1/finance/accounting", headers });
    const denied = await app.inject({
      method: "POST",
      url: `/admin/v1/finance/accounting/${DOC_ID}/release`,
      headers,
    });
    await app.close();
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(denied.headers["cache-control"]).toBe("no-store");
    expect(setTag).toHaveBeenCalledWith("legal_entity", "london_art_exchange");
  });

  describe.each([
    ["try-again", "tryAgain", undefined],
    ["release", "release", undefined],
    ["book-today", "bookToday", { date: "2027-01-05" }],
  ] as const)("%s", (path, method, body) => {
    const url = `/admin/v1/finance/accounting/${DOC_ID}/${path}`;

    it.each(SHOP_STAFF_ROLES)("%s may act only with accounting.write", async (role) => {
      const { app, queue } = await buildApp(role);
      const res = await app.inject({
        method: "POST",
        url,
        headers: actHeaders,
        ...(body ? { payload: body } : {}),
      });
      await app.close();
      expect(res.statusCode).toBe(CAN_ACT.includes(role) ? 200 : 403);
      expect(queue[method]).toHaveBeenCalledTimes(CAN_ACT.includes(role) ? 1 : 0);
    });

    it("is on the step-up list and asks for a recent sign-in", async () => {
      expect(isStepUpPath(url.replace("/admin/v1", "/admin/v1"))).toBe(true);
      const { app, queue } = await buildApp("finance", { authTime: nowSeconds() - 3 * 3600 });
      const res = await app.inject({
        method: "POST",
        url,
        headers: actHeaders,
        ...(body ? { payload: body } : {}),
      });
      await app.close();
      expect(res.statusCode).toBe(403);
      expect(res.json()).toMatchObject({ code: SHOP_API_ERROR_CODES.STEP_UP_REQUIRED });
      expect(queue[method]).not.toHaveBeenCalled();
    });

    it("runs without an Idempotency-Key: asking twice is the service's own no-op", async () => {
      const { app, queue } = await buildApp("finance");
      const res = await app.inject({
        method: "POST",
        url,
        headers,
        ...(body ? { payload: body } : {}),
      });
      await app.close();
      expect(res.statusCode).toBe(200);
      expect(queue[method]).toHaveBeenCalledTimes(1);
    });

    it("answers the service's refusals with their statuses, and the person who asked", async () => {
      for (const [refusal, status] of [
        ["not_found", 404],
        ["not_allowed", 409],
        ["unreadable", 422],
      ] as const) {
        const { app, queue } = await buildApp("finance", {
          queue: { [method]: vi.fn(async () => ({ ok: false, refusal, message: "No." })) },
        });
        const res = await app.inject({
          method: "POST",
          url,
          headers: actHeaders,
          ...(body ? { payload: body } : {}),
        });
        await app.close();
        expect(res.statusCode).toBe(status);
        expect(res.json()).toEqual({ error: "No.", code: refusal });
        expect(queue[method]).toHaveBeenCalledWith({
          documentId: DOC_ID,
          actorUserId: "finance-subject",
          ...(body ?? {}),
        });
      }
    });
  });

  it("answers a release that is not settled yet as a conflict", async () => {
    const { app } = await buildApp("finance", {
      queue: {
        release: vi.fn(async () => ({ ok: false, refusal: "unresolved", message: "Not yet." })),
      },
    });
    const res = await app.inject({
      method: "POST",
      url: `/admin/v1/finance/accounting/${DOC_ID}/release`,
      headers: actHeaders,
    });
    await app.close();
    expect(res.statusCode).toBe(409);
  });
});

describe("the LAX Admin surface holds the real queue service to London Art Exchange", () => {
  function document(
    legalEntity: StoredAccountingDocument["legalEntity"],
    id: string,
  ): StoredAccountingDocument {
    const must = <T>(r: Result<T, string>): T => {
      if (!r.ok) throw new Error(r.refusal.message);
      return r.value;
    };
    const product = legalEntity === "london_art_exchange" ? "shop" : "bid";
    const built = must(
      buildInvoice({
        product,
        sourceId: "01hx3",
        contactReference: must(laxReference(product, "contact", "01hx3")),
        issuedOn: "2026-11-01",
        dueOn: "2026-11-15",
        lines: [
          {
            description: "Print",
            quantity: 1,
            unitNetPence: 10_000,
            treatment: "standard",
            role: "goods",
          },
        ],
      }),
    );
    return {
      id,
      product,
      legalEntity,
      kind: "invoice",
      reference: built.reference,
      sourceEventRef: `evt-${id}`,
      document: built,
      totals: built.totals,
      provider: "books",
      target: { provider: "books", mode: "dry_run" },
      record: {
        kind: "invoice",
        reference: built.reference,
        attempts: 1,
        status: "failed",
        reason: "zoho_books_mapping_no_tax_id",
      } as DocumentRecord,
      lastErrorClass: null,
      createdAt: new Date("2026-11-10T09:00:00Z"),
      updatedAt: new Date("2026-11-11T09:00:00Z"),
    };
  }

  const OTHER_COMPANY = document("london_auction_xchange", DOC_ID);

  /** Hands back the other company's document whatever it is asked, to test the service's own check. */
  class LeakyBrowser implements IAccountingDocumentBrowser, IAccountingDocumentTransitions {
    queries: AccountingQueueQuery[] = [];
    applied: string[] = [];
    async list(query: AccountingQueueQuery) {
      this.queries.push(query);
      return {
        documents: [],
        unreadable: [],
        total: 0,
        counts: { needs_person: 0, failed: 0, waiting: 0, issued: 0 },
        issuedToday: 0,
        lastSent: null,
      };
    }
    async findById() {
      return ok(OTHER_COMPANY);
    }
    async awaitedOf() {
      return new Map();
    }
    async apply(
      id: string,
      _transition: DocumentTransition,
    ): Promise<Result<StoredAccountingDocument, TransitionCode>> {
      this.applied.push(id);
      return ok(OTHER_COMPANY);
    }
  }

  it("asks for London Art Exchange's documents only", async () => {
    const { app, store } = await realQueueAppReady();
    await app.inject({ method: "GET", url: "/admin/v1/finance/accounting?tab=failed", headers });
    await app.close();
    expect(store.queries.map((q) => q.legalEntities)).toEqual([["london_art_exchange"]]);
  });

  it.each(["try-again", "release", "book-today"] as const)(
    "answers 404 to %s for another company's document",
    async (path) => {
      const { app, store } = await realQueueAppReady();
      const res = await app.inject({
        method: "POST",
        url: `/admin/v1/finance/accounting/${DOC_ID}/${path}`,
        headers: actHeaders,
        ...(path === "book-today" ? { payload: { date: "2027-01-05" } } : {}),
      });
      await app.close();
      expect(res.statusCode).toBe(404);
      expect(res.json()).toMatchObject({ code: "not_found" });
      expect(store.applied).toEqual([]);
    },
  );

  async function realQueueAppReady() {
    const store = new LeakyBrowser();
    const queue = new AccountingQueueService({
      access: new SurfaceLegalEntityAccessPolicy(),
      surface: "lax_admin",
      browser: store,
      partFunded: { list: async () => [] },
      transitions: store,
      audit: {
        retryRequested: async () => {},
        bookTodayRequested: async () => {},
        releaseRequested: async () => {},
      },
      booksLink: () => null,
      facts: NO_BID_ACCOUNTING_FACTS,
      lookup: {} as never,
      releaseBasis: { read: async () => null },
    });
    vi.mocked(verifyBearerToken).mockResolvedValue({
      subject: "finance-subject",
      payload: { scope: "shop.admin", acr: OIDC_ACR_SILVER, auth_time: nowSeconds() },
    } as never);
    const deps = createMinimalShopApiTestDeps({
      env: { ...createMinimalShopApiTestDeps().env, SHOP_ADMIN_ENABLED: true },
      staffReader: {
        findActiveByIdentitySubject: async (subject: string) => ({
          roles: ["finance"],
          identitySubjectId: subject,
        }),
        brokerCanAccessClientParty: async () => false,
      },
    });
    deps.admin.accountingQueue = queue;
    const app = createShopApiApp({ deps, logger: false });
    await app.ready();
    return { app, store };
  }
});

describe("the search and the connection card", () => {
  it("reads a reference as the Bid API does", () => {
    expect(referenceOf(undefined)).toBeNull();
    expect(referenceOf("  ")).toBeNull();
    expect(referenceOf(" LAX-SHOP-INV-01 ")).toBe("LAX-SHOP-INV-01");
    expect(() => referenceOf("LAX")).toThrow();
    expect(() => referenceOf("xxxxx-1")).toThrow();
  });

  const at = new Date("2026-11-02T09:00:00Z");
  const row = {
    connectionStatus: "healthy" as const,
    connectedAt: at,
    lastRefreshedAt: at,
    lastRefreshErrorCode: null,
  };

  it("words the connection as connected, needing a reconnect, or not connected", () => {
    expect(booksStatusOf([]).state).toBe("not_connected");
    expect(booksStatusOf([row])).toMatchObject({
      state: "connected",
      connectedAt: at.toISOString(),
      problemCode: null,
    });
    expect(
      booksStatusOf([
        {
          ...row,
          connectionStatus: "needs_reauth",
          lastRefreshErrorCode: "zoho_books_invalid_grant",
        },
      ]),
    ).toMatchObject({ state: "needs_reconnecting", problemCode: "zoho_books_invalid_grant" });
    expect(booksStatusOf([row, row])).toMatchObject({
      state: "needs_reconnecting",
      problemCode: "duplicate_connection",
    });
  });
});
