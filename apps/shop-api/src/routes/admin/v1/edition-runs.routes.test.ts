import { verifyBearerToken } from "@auction/auth/token-verifier";
import { OIDC_ACR_SILVER } from "@auction/identity-contracts";
import type { ShopStaffRole } from "@auction/shop-domain";
import { describe, expect, it, vi } from "vitest";

vi.mock("@auction/auth/token-verifier", () => ({
  verifyBearerToken: vi.fn(),
}));

import type { AdminRoutesDeps } from "../../../admin-route-deps.js";
import { createShopApiApp } from "../../../app.js";
import { createMinimalShopApiTestDeps } from "../../../test-app-deps.js";

const headers = {
  authorization: "Bearer admin-token-placeholder-minimum-length",
  "idempotency-key": "88888888-8888-4888-8888-888888888888",
};
const ARTWORK = "11111111-1111-4111-8111-111111111111";
const FACTS = {
  numbering: "none",
  signature: { kind: "unsigned" },
  certificate: { kind: "none" },
};

type EditionRuns = AdminRoutesDeps["editionRuns"];

async function buildApp(
  role: ShopStaffRole,
  overrides: { [K in keyof EditionRuns]?: Partial<EditionRuns[K]> } = {},
  printCatalogueMaster: "lax" | "zoho" = "lax",
) {
  vi.mocked(verifyBearerToken).mockReset();
  vi.mocked(verifyBearerToken).mockResolvedValue({
    subject: `${role}-subject`,
    payload: {
      scope: "shop.admin",
      acr: OIDC_ACR_SILVER,
      auth_time: Math.floor(Date.now() / 1000),
    },
  } as never);
  const base = createMinimalShopApiTestDeps();
  const runs = base.admin.editionRuns;
  const app = createShopApiApp({
    deps: createMinimalShopApiTestDeps({
      env: { ...base.env, SHOP_ADMIN_ENABLED: true },
      staffReader: {
        findActiveByIdentitySubject: async (subject) => ({
          roles: [role],
          identitySubjectId: subject,
        }),
        brokerCanAccessClientParty: async () => false,
      },
      admin: {
        ...base.admin,
        printCatalogueMaster,
        editionRuns: {
          runs: { ...runs.runs, ...overrides.runs },
          facts: { ...runs.facts, ...overrides.facts },
          stock: { ...runs.stock, ...overrides.stock },
          listings: { ...runs.listings, ...overrides.listings },
          printsFromOriginal: { ...runs.printsFromOriginal, ...overrides.printsFromOriginal },
          setApart: { ...runs.setApart, ...overrides.setApart },
        },
      },
    }),
    logger: false,
  });
  await app.ready();
  return app;
}

describe("admin edition run routes", () => {
  it("saves facts for catalogue editors, with the actor and the key", async () => {
    const save = vi.fn(async () => ({ factsVersion: "2026-10-01T10:00:00.000Z", confirmed: true }));
    const app = await buildApp("catalogue_editor", { facts: { save } });
    const response = await app.inject({
      method: "PUT",
      url: `/admin/v1/artworks/${ARTWORK}/edition-facts`,
      headers,
      payload: { facts: FACTS, confirmed: true, expectedFactsVersion: null },
    });
    expect(response.statusCode).toBe(200);
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        artworkId: ARTWORK,
        confirmed: true,
        actorSubjectId: "catalogue_editor-subject",
        idempotencyKey: headers["idempotency-key"],
      }),
    );
    await app.close();
  });

  it("keeps correcting sold facts to shop admins", async () => {
    const payload = { facts: FACTS, reason: "Wrong signature", expectedFactsVersion: null };
    const editor = await buildApp("catalogue_editor");
    const refused = await editor.inject({
      method: "POST",
      url: `/admin/v1/artworks/${ARTWORK}/edition-facts/correct`,
      headers,
      payload,
    });
    expect(refused.statusCode).toBe(403);
    await editor.close();
    const admin = await buildApp("shop_admin");
    const allowed = await admin.inject({
      method: "POST",
      url: `/admin/v1/artworks/${ARTWORK}/edition-facts/correct`,
      headers,
      payload,
    });
    expect(allowed.statusCode).toBe(200);
    expect(allowed.json().affectedOrders).toBe(0);
    await admin.close();
  });

  it("takes an open run's ratio and a batch's quantity, which the ratio apportions", async () => {
    const replace = vi.fn(async () => ({ version: "2026-10-01T10:00:00.000Z" }));
    const add = vi.fn(async () => ({
      batchId: "00000000-0000-4000-8000-000000000030",
      firstStockRef: 1,
      quantity: 20,
      buyerCount: 0,
      artistCount: 8,
      laxCount: 12,
      heldForBuyerCount: 9,
      laxPrintsOnSale: 12,
    }));
    const app = await buildApp("catalogue_editor", { runs: { replace }, stock: { add } });
    const run = await app.inject({
      method: "PUT",
      url: `/admin/v1/artworks/${ARTWORK}/run`,
      headers,
      payload: {
        spec: { type: "open", ratio: { buyer: 10, artist: 10, lax: 4 } },
        proofsKept: { ap: 0, pp: 0, hc: 0, bat: 0 },
        expectedVersion: "2026-10-01T10:00:00.000Z",
      },
    });
    expect(run.statusCode).toBe(200);
    expect(replace).toHaveBeenLastCalledWith(
      expect.objectContaining({ run: { type: "open", ratio: { buyer: 10, artist: 10, lax: 4 } } }),
    );
    const batch = await app.inject({
      method: "POST",
      url: `/admin/v1/artworks/${ARTWORK}/stock-batches`,
      headers,
      payload: { quantity: 20, custody: "unprinted" },
    });
    expect(batch.statusCode).toBe(200);
    expect(batch.json()).toMatchObject({ buyerCount: 0, heldForBuyerCount: 9, artistCount: 8 });
    expect(add).toHaveBeenLastCalledWith(
      expect.objectContaining({
        batch: { quantity: 20, custodyStatus: "unprinted", storageLocation: null },
      }),
    );
    // LAX Admin from the release before sent the split: only its total is used.
    const legacy = await app.inject({
      method: "POST",
      url: `/admin/v1/artworks/${ARTWORK}/stock-batches`,
      headers,
      payload: { buyerCount: 9, artistCount: 8, laxCount: 3, custody: "unprinted" },
    });
    expect(legacy.statusCode).toBe(200);
    expect(add).toHaveBeenLastCalledWith(
      expect.objectContaining({
        batch: { quantity: 20, custodyStatus: "unprinted", storageLocation: null },
      }),
    );
    const both = await app.inject({
      method: "POST",
      url: `/admin/v1/artworks/${ARTWORK}/stock-batches`,
      headers,
      payload: { quantity: 20, artistCount: 8, custody: "unprinted" },
    });
    // Refused as every rule the shop domain checks is: who holds the prints is never chosen.
    expect(both.statusCode).toBe(409);
    expect(both.json().message).toContain("the run's ratio decides who holds them");
    // Each kind of run reaches the service whole, not stripped to its type.
    for (const spec of [
      { type: "custom_limited", size: 10, allocation: { buyer: 0, artist: 5, lax: 5 } },
      { type: "open", defaultArtistPct: 40 },
    ]) {
      const response = await app.inject({
        method: "PUT",
        url: `/admin/v1/artworks/${ARTWORK}/run`,
        headers,
        payload: {
          spec,
          proofsKept: { ap: 0, pp: 0, hc: 0, bat: 0 },
          expectedVersion: "2026-10-01T10:00:00.000Z",
        },
      });
      expect(response.statusCode).toBe(200);
      expect(replace).toHaveBeenLastCalledWith(expect.objectContaining({ run: spec }));
    }
    const negative = await app.inject({
      method: "PUT",
      url: `/admin/v1/artworks/${ARTWORK}/run`,
      headers,
      payload: {
        spec: { type: "open", ratio: { buyer: -1, artist: 10, lax: 4 } },
        expectedVersion: "2026-10-01T10:00:00.000Z",
      },
    });
    expect(negative.statusCode).toBe(400);
    await app.close();
  });

  it("refuses edition run writes to staff without catalogue access", async () => {
    const app = await buildApp("finance");
    const response = await app.inject({
      method: "POST",
      url: `/admin/v1/artworks/${ARTWORK}/stock-batches`,
      headers,
      payload: { artistCount: 5, laxCount: 5, custody: "unprinted" },
    });
    expect(response.statusCode).toBe(403);
    await app.close();
  });

  it("passes the shop admin's hors commerce approval and price access to the listing", async () => {
    const createProofListing = vi.fn(async () => ({
      artworkId: ARTWORK,
      slug: "harbour-hors-commerce-proof",
      version: "2026-10-01T10:00:00.000Z",
    }));
    const editor = await buildApp("catalogue_editor", { listings: { createProofListing } });
    await editor.inject({
      method: "POST",
      url: `/admin/v1/artworks/${ARTWORK}/proof-listings`,
      headers,
      payload: { proofType: "hc", count: 1, owner: "lax", horsCommerceApproved: true },
    });
    expect(createProofListing).toHaveBeenLastCalledWith(
      expect.objectContaining({
        canApproveHorsCommerce: false,
        canSetPrice: false,
        horsCommerceApproved: true,
      }),
    );
    await editor.close();
    const admin = await buildApp("shop_admin", { listings: { createProofListing } });
    await admin.inject({
      method: "POST",
      url: `/admin/v1/artworks/${ARTWORK}/proof-listings`,
      headers,
      payload: { proofType: "hc", count: 1, owner: "lax", horsCommerceApproved: true },
    });
    expect(createProofListing).toHaveBeenLastCalledWith(
      expect.objectContaining({ canApproveHorsCommerce: true, canSetPrice: true }),
    );
    await admin.close();
  });

  it("creates prints of an original for catalogue editors, with the actor, key and run", async () => {
    const create = vi.fn(async () => ({
      artworkId: ARTWORK,
      slug: "harbour-prints",
      version: "2026-10-01T10:00:00.000Z",
      editionCount: 24,
    }));
    const app = await buildApp("catalogue_editor", { printsFromOriginal: { create } });
    const response = await app.inject({
      method: "POST",
      url: `/admin/v1/artworks/${ARTWORK}/prints`,
      headers,
      payload: { title: "Harbour", run: { spec: { type: "lax_standard" } } },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().editionCount).toBe(24);
    expect(create).toHaveBeenCalledWith({
      originalArtworkId: ARTWORK,
      title: "Harbour",
      run: { spec: { type: "lax_standard" } },
      actorSubjectId: "catalogue_editor-subject",
      idempotencyKey: headers["idempotency-key"],
    });
    await app.close();
  });

  it("refuses creating prints to staff without catalogue access, and a missing title or run", async () => {
    const create = vi.fn();
    const finance = await buildApp("finance", { printsFromOriginal: { create } });
    const refused = await finance.inject({
      method: "POST",
      url: `/admin/v1/artworks/${ARTWORK}/prints`,
      headers,
      payload: { title: "Harbour", run: { spec: { type: "lax_standard" } } },
    });
    expect(refused.statusCode).toBe(403);
    await finance.close();
    const editor = await buildApp("catalogue_editor", { printsFromOriginal: { create } });
    for (const payload of [{ run: { spec: { type: "lax_standard" } } }, { title: "Harbour" }]) {
      const response = await editor.inject({
        method: "POST",
        url: `/admin/v1/artworks/${ARTWORK}/prints`,
        headers,
        payload,
      });
      expect(response.statusCode).toBe(400);
    }
    expect(create).not.toHaveBeenCalled();
    await editor.close();
  });

  it("needs an idempotency key and refuses a malformed run", async () => {
    const app = await buildApp("shop_admin");
    const noKey = await app.inject({
      method: "PUT",
      url: `/admin/v1/artworks/${ARTWORK}/run`,
      headers: { authorization: headers.authorization },
      payload: {
        spec: { type: "lax_standard" },
        proofsKept: { ap: 0, pp: 0, hc: 0, bat: 0 },
        expectedVersion: "2026-10-01T10:00:00.000Z",
      },
    });
    expect(noKey.statusCode).toBe(400);
    const malformed = await app.inject({
      method: "PUT",
      url: `/admin/v1/artworks/${ARTWORK}/run`,
      headers,
      payload: { spec: { type: "triple" }, expectedVersion: "2026-10-01T10:00:00.000Z" },
    });
    expect(malformed.statusCode).toBe(400);
    await app.close();
  });

  describe("setting a print apart", () => {
    const EDITION = "22222222-2222-4222-8222-222222222222";
    const url = `/admin/v1/artworks/${ARTWORK}/prints/${EDITION}/set-apart`;
    const payload = {
      differences: { remarque: { medium: "pencil", place: "lower_margin" } },
      printPricePence: 42000,
    };
    const result = { artworkId: ARTWORK, slug: "tide-line-no-3", version: "v1" };

    it("hands the print, what differs and the price to the use case, with the actor and key", async () => {
      const setApart = vi.fn(async () => result);
      const app = await buildApp("shop_admin", { setApart: { setApart } });
      const response = await app.inject({ method: "POST", url, headers, payload });
      expect(response.statusCode).toBe(200);
      expect(setApart).toHaveBeenCalledWith(
        expect.objectContaining({
          runArtworkId: ARTWORK,
          editionId: EDITION,
          differences: payload.differences,
          printPricePence: 42000,
          canSetPrice: true,
          actorSubjectId: "shop_admin-subject",
          idempotencyKey: headers["idempotency-key"],
        }),
      );
      await app.close();
    });

    it("tells the use case when the editor cannot set a price", async () => {
      const setApart = vi.fn(async () => result);
      const app = await buildApp("catalogue_editor", { setApart: { setApart } });
      await app.inject({ method: "POST", url, headers, payload });
      expect(setApart).toHaveBeenCalledWith(expect.objectContaining({ canSetPrice: false }));
      await app.close();
    });

    it("refuses a request with no price, a price of nothing or a choice off the list", async () => {
      const setApart = vi.fn(async () => result);
      const app = await buildApp("shop_admin", { setApart: { setApart } });
      for (const body of [
        { differences: payload.differences },
        { ...payload, differences: { remarque: { medium: "crayon", place: "lower_margin" } } },
        { ...payload, printPricePence: 0 },
      ]) {
        const response = await app.inject({ method: "POST", url, headers, payload: body });
        expect(response.statusCode).toBe(400);
      }
      expect(setApart).not.toHaveBeenCalled();
      await app.close();
    });

    it("returns a print to its run from the listing", async () => {
      const returnToRun = vi.fn(async () => ({ artworkId: ARTWORK, version: "v2" }));
      const app = await buildApp("catalogue_editor", { setApart: { returnToRun } });
      const response = await app.inject({
        method: "POST",
        url: `/admin/v1/artworks/${ARTWORK}/return-print`,
        headers,
      });
      expect(response.statusCode).toBe(200);
      expect(returnToRun).toHaveBeenCalledWith(
        expect.objectContaining({
          listingArtworkId: ARTWORK,
          actorSubjectId: "catalogue_editor-subject",
        }),
      );
      await app.close();
    });

    it("keeps the use case away from roles that cannot write the catalogue", async () => {
      const setApart = vi.fn(async () => result);
      const app = await buildApp("read_only", { setApart: { setApart } });
      const response = await app.inject({ method: "POST", url, headers, payload });
      expect(response.statusCode).toBe(403);
      expect(setApart).not.toHaveBeenCalled();
      await app.close();
    });
  });

  it("refuses Zoho-owned run edits with 409 managed_in_zoho once Zoho is the print catalogue master", async () => {
    const replace = vi.fn(async () => ({ version: "2026-10-01T10:00:00.000Z" }));
    const create = vi.fn();
    const createCompanionListing = vi.fn();
    const app = await buildApp(
      "catalogue_editor",
      { runs: { replace }, printsFromOriginal: { create }, listings: { createCompanionListing } },
      "zoho",
    );
    const run = await app.inject({
      method: "PUT",
      url: `/admin/v1/artworks/${ARTWORK}/run`,
      headers,
      payload: {
        spec: { type: "lax_standard" },
        proofsKept: { ap: 0, pp: 0, hc: 0, bat: 0 },
        expectedVersion: "2026-10-01T10:00:00.000Z",
      },
    });
    expect(run.statusCode).toBe(409);
    expect(run.json()).toMatchObject({ code: "shop.managed_in_zoho" });
    const prints = await app.inject({
      method: "POST",
      url: `/admin/v1/artworks/${ARTWORK}/prints`,
      headers,
      payload: { title: "Prints", run: { spec: { type: "lax_standard" } } },
    });
    expect(prints.statusCode).toBe(409);
    expect(replace).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
    expect(createCompanionListing).not.toHaveBeenCalled();
  });

  it("refuses a proof listing with 409 managed_in_zoho once Zoho is the master", async () => {
    const createProofListing = vi.fn();
    const app = await buildApp("shop_admin", { listings: { createProofListing } }, "zoho");
    const response = await app.inject({
      method: "POST",
      url: `/admin/v1/artworks/${ARTWORK}/proof-listings`,
      headers,
      payload: { proofType: "ap", count: 1, owner: "lax", printPricePence: 30_000 },
    });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({ code: "shop.managed_in_zoho" });
    expect(createProofListing).not.toHaveBeenCalled();
    await app.close();
  });

  it("keeps the same edits open while LAX is the master (the default)", async () => {
    const replace = vi.fn(async () => ({ version: "2026-10-01T10:00:00.000Z" }));
    const app = await buildApp("catalogue_editor", { runs: { replace } });
    const run = await app.inject({
      method: "PUT",
      url: `/admin/v1/artworks/${ARTWORK}/run`,
      headers,
      payload: {
        spec: { type: "lax_standard" },
        proofsKept: { ap: 0, pp: 0, hc: 0, bat: 0 },
        expectedVersion: "2026-10-01T10:00:00.000Z",
      },
    });
    expect(run.statusCode).toBe(200);
    expect(replace).toHaveBeenCalledOnce();
  });
});
