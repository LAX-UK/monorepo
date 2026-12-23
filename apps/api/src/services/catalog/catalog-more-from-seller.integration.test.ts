import { createDb } from "@auction/db";
import { legalEntity, lot, sale } from "@auction/db/schema";
import type { IPublicLotResultReader } from "@auction/persistence/interfaces";
import {
  DrizzleLotRepository,
  DrizzlePublicLotResultReader,
  DrizzleSaleRepository,
} from "@auction/persistence/repositories";
import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createCatalogLotReadHttpFixture } from "../../testing/catalog-lot-read-http-fixture.js";
import {
  deleteIdentityUserFixtures,
  seedIdentityUserFixtures,
} from "../../testing/identity-user-fixtures.js";
import { CachedCatalogueListService } from "../cached-catalogue-list.service.js";
import { listLotsForPublicApi } from "../lot/lot-public-api.js";
import type { LotServiceDeps } from "../lot/lot-types.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

const SELLER_NAME = "Sentinel Consignor Gallery";
const P = "5e11e500-0000-4000-8000-";
const id = (n: number) => `${P}${String(n).padStart(12, "0")}`;

const ids = {
  seller: id(1),
  otherSeller: id(2),
  openSale: id(10),
  testSale: id(11),
  draftSale: id(12),
  endedSale: id(13),
  current: id(100),
  endsLater: id(101),
  endsSoonest: id(102),
  upcoming: id(103),
  upcomingLater: id(104),
  draftLot: id(105),
  withdrawn: id(106),
  deleted: id(107),
  inTestSale: id(108),
  inDraftSale: id(109),
  otherSellersLot: id(110),
  ended: id(111),
  voided: id(112),
  standaloneOpen: id(113),
};
const allLotIds = Array.from({ length: 14 }, (_, i) => id(100 + i));
const userId = "more-from-seller-user";

describe.skipIf(!HAS_DB)("more from the same seller (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const lotRepo = new DrizzleLotRepository(db);
  const saleRepo = new DrizzleSaleRepository(db);
  const t = new Date("2026-10-01T00:00:00Z");
  const hour = (n: number) => new Date(Date.UTC(2099, 0, 1, n));

  async function cleanup() {
    await db.delete(lot).where(inArray(lot.id, allLotIds));
    await db
      .delete(sale)
      .where(inArray(sale.id, [ids.openSale, ids.testSale, ids.draftSale, ids.endedSale]));
    await db.delete(legalEntity).where(inArray(legalEntity.id, [ids.seller, ids.otherSeller]));
    await deleteIdentityUserFixtures(db, [userId]);
  }

  beforeAll(async () => {
    await cleanup();
    await seedIdentityUserFixtures(db, [
      {
        id: userId,
        name: "Seller person",
        email: "more-from-seller@integration.test",
        createdAt: t,
        updatedAt: t,
      },
    ]);
    const entity = (entityId: string, displayName: string) => ({
      id: entityId,
      displayName,
      kind: "organisation" as const,
      subkind: "gallery" as const,
      createdByUserId: userId,
      status: "approved" as const,
      createdAt: t,
      updatedAt: t,
    });
    await db
      .insert(legalEntity)
      .values([entity(ids.seller, SELLER_NAME), entity(ids.otherSeller, "Another Gallery")]);
    const saleRow = (saleId: string, status: "active" | "draft" | "ended", isTest = false) => ({
      id: saleId,
      title: `Sale ${saleId.slice(-3)}`,
      status,
      isTest,
      startTime: hour(1),
      endTime: hour(23),
      createdByLegalEntityId: ids.seller,
    });
    await db
      .insert(sale)
      .values([
        saleRow(ids.openSale, "active"),
        saleRow(ids.testSale, "active", true),
        saleRow(ids.draftSale, "draft"),
        saleRow(ids.endedSale, "ended"),
      ]);
    let n = 0;
    const lotRow = (
      lotId: string,
      saleId: string | null,
      status: "active" | "scheduled" | "draft" | "cancelled" | "ended" | "voided",
      endHour: number,
      over: { seller?: string; deletedAt?: Date } = {},
    ) => ({
      id: lotId,
      saleId,
      lotNumber: ++n,
      title: `Lot ${lotId.slice(-3)}`,
      sellerLegalEntityId: over.seller ?? ids.seller,
      auctionType: "english" as const,
      startingPrice: "100",
      currentPrice: "100",
      status,
      startTime: hour(0),
      endTime: hour(endHour),
      deletedAt: over.deletedAt ?? null,
    });
    await db
      .insert(lot)
      .values([
        lotRow(ids.current, ids.openSale, "active", 5),
        lotRow(ids.endsLater, ids.openSale, "active", 20),
        lotRow(ids.endsSoonest, ids.openSale, "active", 2),
        lotRow(ids.upcoming, ids.openSale, "scheduled", 3),
        lotRow(ids.upcomingLater, ids.openSale, "scheduled", 9),
        lotRow(ids.draftLot, ids.openSale, "draft", 4),
        lotRow(ids.withdrawn, ids.openSale, "cancelled", 4),
        lotRow(ids.deleted, ids.openSale, "active", 1, { deletedAt: t }),
        lotRow(ids.inTestSale, ids.testSale, "active", 1),
        lotRow(ids.inDraftSale, ids.draftSale, "scheduled", 1),
        lotRow(ids.otherSellersLot, ids.openSale, "active", 1, { seller: ids.otherSeller }),
        lotRow(ids.ended, ids.endedSale, "ended", 1),
        lotRow(ids.voided, ids.openSale, "voided", 1),
        lotRow(ids.standaloneOpen, null, "active", 30),
      ]);
  });

  afterAll(cleanup);

  function http(publicLotResults: IPublicLotResultReader | null = null) {
    const deps = {
      lotRepo,
      saleRepo,
      saleChannelReader: null,
      publicLotResults,
      catalogueMediaUrlResolver: undefined,
      mediaAssetEnricher: undefined,
    } as unknown as LotServiceDeps;
    return createCatalogLotReadHttpFixture({
      lotService: {
        getById: (lotId: string) => lotRepo.findById(lotId),
        listLotsForPublicApi: (filter, role, staff, members, serverPartyFilter) =>
          listLotsForPublicApi(deps, filter, role, staff, members, serverPartyFilter),
      },
      saleService: {
        getByIdForPublicCatalog: (saleId: string) => saleRepo.findById(saleId),
        findByIds: (saleIds: string[]) => saleRepo.findByIds(saleIds),
      },
      cachedCatalogueListService: new CachedCatalogueListService(
        { get: async () => null, set: vi.fn(async () => {}), del: vi.fn(async () => {}) },
        60,
      ),
    });
  }

  const read = async (lotId: string) => {
    const response = await http().listMoreFromSeller({ lotId });
    return {
      status: response.status,
      json: JSON.stringify(response.body),
      ids: ((response.body as { data?: Array<{ id: string }> }).data ?? []).map((l) => l.id),
    };
  };

  it("lists the seller's other open lots by close, then upcoming, and nothing else", async () => {
    const result = await read(ids.current);
    expect(result.status).toBe(200);
    expect(result.ids).toEqual([
      ids.endsSoonest,
      ids.endsLater,
      ids.standaloneOpen,
      ids.upcoming,
      ids.upcomingLater,
    ]);
  });

  it("never lists unpublished, withdrawn, deleted, voided, ended, test-sale or other sellers' lots", async () => {
    const { ids: listed } = await read(ids.current);
    for (const hidden of [
      ids.current,
      ids.draftLot,
      ids.withdrawn,
      ids.deleted,
      ids.voided,
      ids.ended,
      ids.inTestSale,
      ids.inDraftSale,
      ids.otherSellersLot,
    ]) {
      expect(listed).not.toContain(hidden);
    }
  });

  it("names no seller anywhere in the response: no id, account, user or name", async () => {
    const { json } = await read(ids.current);
    for (const secret of [ids.seller, userId, SELLER_NAME, "Seller person"]) {
      expect(json).not.toContain(secret);
    }
    for (const key of ["seller", "Seller", "legalEntity", "consignor"]) {
      expect(json).not.toContain(key);
    }
  });

  it("names the sale each lot belongs to", async () => {
    const { body } = await http().listMoreFromSeller({ lotId: ids.current });
    const rows = (body as { data: Array<{ id: string; saleTitle: string | null }> }).data;
    expect(rows.find((l) => l.id === ids.endsSoonest)?.saleTitle).toBe(
      `Sale ${ids.openSale.slice(-3)}`,
    );
    expect(rows.find((l) => l.id === ids.standaloneOpen)?.saleTitle).toBeNull();
  });

  it("names no seller either when production's result presenter strips the rows", async () => {
    const response = await http(new DrizzlePublicLotResultReader(db)).listMoreFromSeller({
      lotId: ids.current,
    });
    const json = JSON.stringify(response.body);
    expect(response.status).toBe(200);
    expect(json).toContain(ids.endsSoonest);
    for (const secret of [ids.seller, userId, SELLER_NAME, "Seller person"]) {
      expect(json).not.toContain(secret);
    }
    for (const key of ["seller", "Seller", "legalEntity", "consignor"]) {
      expect(json).not.toContain(key);
    }
  });

  it("answers 404 for a lot the public cannot read, and so lists nothing of its seller", async () => {
    for (const hidden of [ids.draftLot, ids.deleted, ids.inTestSale, ids.inDraftSale, ids.voided]) {
      const result = await read(hidden);
      expect(result.status).toBe(404);
      expect(result.ids).toEqual([]);
    }
  });

  it("is empty for a withdrawn lot of a public sale", async () => {
    expect(await read(ids.withdrawn)).toMatchObject({ status: 200, ids: [] });
  });

  it("gives another seller's lot only that seller's lots", async () => {
    expect((await read(ids.otherSellersLot)).ids).toEqual([]);
  });
});
